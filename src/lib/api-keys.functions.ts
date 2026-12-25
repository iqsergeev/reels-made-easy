import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  API_KEYS_MAX,
  API_KEY_NAME_MAX,
  apiKeyPrefix,
  cleanKeyName,
  generateApiKey,
  hashApiKey,
  type ApiKeyItem,
} from "./api-keys";
import { isMissingRelation } from "./reel-batches.functions";
import { KEY_EXPIRY_OPTIONS, MCP_AREAS, defaultScopes, expiryIso, hasAnyScope, normalizeScopes, type McpScopes } from "./mcp-scopes";

/**
 * API-ключи для MCP в кабинете: список, создание (ключ отдаём один раз), отзыв.
 * Всё под RLS владельца (миграция 0070): клиент видит только свои ключи и не видит хеши.
 */
type Row = {
  id: string;
  name: string | null;
  prefix: string;
  created_at: string;
  last_used_at: string | null;
  scopes?: unknown;
  expires_at?: string | null;
  actions_enabled?: boolean | null;
};
const COLUMNS = "id, name, prefix, created_at, last_used_at, scopes, expires_at, actions_enabled";
/** До миграции 0079 колонок прав и срока нет: читаем без них. */
const COLUMNS_OLD = "id, name, prefix, created_at, last_used_at";
const isMissingColumn = (e: { code?: string; message?: string } | null) =>
  Boolean(e && (e.code === "42703" || /column .* does not exist|scopes|expires_at/i.test(e.message ?? "")));
const UNAVAILABLE = "API-ключи пока недоступны. Попробуй позже.";

function toItem(r: Row): ApiKeyItem {
  return {
    id: r.id,
    name: r.name ?? "",
    prefix: r.prefix,
    createdAt: r.created_at,
    lastUsedAt: r.last_used_at,
    scopes: normalizeScopes(r.scopes ?? null),
    expiresAt: r.expires_at ?? null,
    actionsEnabled: r.actions_enabled === true,
  };
}

// Таблицы нет в сгенерированных типах: работаем без схемы.
const keysTable = (db: unknown) => (db as SupabaseClient).from("api_keys");

/** Новый ключ под RLS владельца: проверка лимита, вставка хеша. Ключ целиком - только в ответе. */
export async function insertApiKeyFor(
  db: unknown,
  userId: string,
  name: string,
  opts: { scopes?: McpScopes; expiresInDays?: number | null; actionsEnabled?: boolean } = {},
): Promise<{ ok: true; key: string; item: ApiKeyItem } | { ok: false; error: string }> {
  const scopes = opts.scopes ?? defaultScopes();
  if (!hasAnyScope(scopes)) return { ok: false, error: "Включи хотя бы один раздел: чтение или запись." };
  const { count, error: countError } = await keysTable(db)
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .is("revoked_at", null);
  if (countError) return { ok: false, error: UNAVAILABLE };
  if ((count ?? 0) >= API_KEYS_MAX) {
    return { ok: false, error: `Можно держать до ${API_KEYS_MAX} ключей. Отзови ненужный и создай новый.` };
  }
  const key = generateApiKey();
  const { data: row, error } = await keysTable(db)
    .insert({
      user_id: userId,
      name: cleanKeyName(name) || "MCP",
      prefix: apiKeyPrefix(key),
      key_hash: await hashApiKey(key),
      scopes,
      expires_at: expiryIso(opts.expiresInDays ?? null),
      // С 1.645 любой новый ключ (из кабинета и из входа через OAuth) создаётся с включёнными действиями
      // и полными правами; выключить отдельные действия можно переключателем в списке ключей.
      actions_enabled: opts.actionsEnabled !== false,
    })
    .select(COLUMNS)
    .single();
  if (error || !row) {
    console.error("api key create failed", error?.code ?? "error");
    return { ok: false, error: "Не получилось создать ключ. Попробуй ещё раз." };
  }
  return { ok: true, key, item: toItem(row as Row) };
}

export const listApiKeys = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ ok: boolean; keys: ApiKeyItem[]; error?: string }> => {
    const query = (cols: string) =>
      keysTable(context.supabase)
        .select(cols)
        .eq("user_id", context.userId)
        .is("revoked_at", null)
        .order("created_at", { ascending: false })
        .limit(API_KEYS_MAX);
    let { data, error } = await query(COLUMNS);
    if (error && isMissingColumn(error)) ({ data, error } = await query(COLUMNS_OLD));
    if (error) {
      if (!isMissingRelation(error)) console.error("api keys list failed", error.code ?? "error");
      return { ok: false, keys: [], error: UNAVAILABLE };
    }
    return { ok: true, keys: ((data ?? []) as unknown as Row[]).map(toItem) };
  });

export const createApiKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        name: z.string().max(API_KEY_NAME_MAX * 2).default(""),
        scopes: z
          .object(Object.fromEntries(MCP_AREAS.map((a) => [a, z.object({ read: z.boolean(), write: z.boolean() })])))
          .partial()
          .optional(),
        expiresInDays: z
          .number()
          .int()
          .nullable()
          .optional()
          .refine((v) => v === undefined || (KEY_EXPIRY_OPTIONS as readonly (number | null)[]).includes(v), "Неверный срок"),
      })
      .parse(d),
  )
  .handler(
    async ({ data, context }): Promise<{ ok: true; key: string; item: ApiKeyItem } | { ok: false; error: string }> =>
      // Ключ целиком уходит только в этот ответ: в базе и логах его нет.
      insertApiKeyFor(context.supabase, context.userId, data.name, {
        scopes: data.scopes ? normalizeScopes(data.scopes) : defaultScopes(),
        expiresInDays: data.expiresInDays ?? null,
      }),
  );

export const revokeApiKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: boolean; error?: string }> => {
    const { error } = await keysTable(context.supabase)
      .update({ revoked_at: new Date().toISOString() })
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .is("revoked_at", null);
    if (error) {
      console.error("api key revoke failed", error.code ?? "error");
      return { ok: false, error: "Не получилось отозвать ключ. Попробуй ещё раз." };
    }
    return { ok: true };
  });

/** Переключатель «Действия» у ключа: под RLS владельца, действует на MCP-сервере со следующего запроса. */
export const setApiKeyActions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), enabled: z.boolean() }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: boolean; error?: string }> => {
    const { data: row, error } = await keysTable(context.supabase)
      .update({ actions_enabled: data.enabled })
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .is("revoked_at", null)
      .select("id")
      .maybeSingle();
    if (error || !row) {
      console.error("api key actions update failed", error?.code ?? "not found");
      return { ok: false, error: "Не получилось сохранить переключатель «Действия». Попробуй ещё раз." };
    }
    return { ok: true };
  });
