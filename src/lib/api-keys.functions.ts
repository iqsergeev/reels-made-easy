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

/**
 * API-ключи для MCP в кабинете: список, создание (ключ отдаём один раз), отзыв.
 * Всё под RLS владельца (миграция 0070): клиент видит только свои ключи и не видит хеши.
 */
type Row = { id: string; name: string | null; prefix: string; created_at: string; last_used_at: string | null };
const COLUMNS = "id, name, prefix, created_at, last_used_at";
const UNAVAILABLE = "API-ключи пока недоступны. Попробуй позже.";

function toItem(r: Row): ApiKeyItem {
  return { id: r.id, name: r.name ?? "", prefix: r.prefix, createdAt: r.created_at, lastUsedAt: r.last_used_at };
}

// Таблицы нет в сгенерированных типах: работаем без схемы.
const keysTable = (db: unknown) => (db as SupabaseClient).from("api_keys");

/** Новый ключ под RLS владельца: проверка лимита, вставка хеша. Ключ целиком - только в ответе. */
export async function insertApiKeyFor(
  db: unknown,
  userId: string,
  name: string,
): Promise<{ ok: true; key: string; item: ApiKeyItem } | { ok: false; error: string }> {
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
    .insert({ user_id: userId, name: cleanKeyName(name) || "MCP", prefix: apiKeyPrefix(key), key_hash: await hashApiKey(key) })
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
    const { data, error } = await keysTable(context.supabase)
      .select(COLUMNS)
      .eq("user_id", context.userId)
      .is("revoked_at", null)
      .order("created_at", { ascending: false })
      .limit(API_KEYS_MAX);
    if (error) {
      if (!isMissingRelation(error)) console.error("api keys list failed", error.code ?? "error");
      return { ok: false, keys: [], error: UNAVAILABLE };
    }
    return { ok: true, keys: ((data ?? []) as Row[]).map(toItem) };
  });

export const createApiKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ name: z.string().max(API_KEY_NAME_MAX * 2).default("") }).parse(d))
  .handler(
    async ({ data, context }): Promise<{ ok: true; key: string; item: ApiKeyItem } | { ok: false; error: string }> =>
      // Ключ целиком уходит только в этот ответ: в базе и логах его нет.
      insertApiKeyFor(context.supabase, context.userId, data.name),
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
