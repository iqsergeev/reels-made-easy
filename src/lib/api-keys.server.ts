/**
 * Проверка API-ключа MCP: только по хешу, одним вызовом service-role функции
 * mcp_authenticate (0070): ключ не отозван, лимит запросов на ключ в окне, last_used_at.
 * Сам ключ не логируем. Вместо ключа можно прислать OAuth-токен xro_ (0071) - права берём у его ключа.
 * Права по разделам и срок действия (0079) читаем по id ключа; истёкший ключ - 401.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { MCP_RATE_LIMIT, MCP_RATE_WINDOW_SECONDS, bearerAccessToken, bearerApiKey, hashApiKey } from "./api-keys";
import { isExpired, normalizeScopes, type McpScopes } from "./mcp-scopes";

export type ApiKeyAuth =
  | { ok: true; userId: string; keyId: string; scopes: McpScopes; actionsEnabled: boolean }
  | { ok: false; status: 401 | 429 | 503 };

async function admin(): Promise<SupabaseClient> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as SupabaseClient;
}

/** Права и срок ключа. До миграции 0079 колонок нет - полный доступ, как раньше. */
export async function keyScopes(
  keyId: string,
  userId: string,
): Promise<{ scopes: McpScopes; expired: boolean; actionsEnabled: boolean } | null> {
  const { data, error } = await (await admin())
    .from("api_keys")
    .select("scopes, expires_at, actions_enabled")
    .eq("id", keyId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    if (error.code === "42703") return { scopes: normalizeScopes(null), expired: false, actionsEnabled: false };
    console.error("mcp key scopes failed", error.code ?? "error");
    return null;
  }
  const row = data as { scopes?: unknown; expires_at?: string | null; actions_enabled?: boolean | null } | null;
  if (!row) return null;
  return {
    scopes: normalizeScopes(row.scopes ?? null),
    expired: isExpired(row.expires_at ?? null),
    actionsEnabled: row.actions_enabled === true,
  };
}

async function rawAuth(authorization: string | null): Promise<
  { ok: true; userId: string; keyId: string } | { ok: false; status: 401 | 429 | 503 }
> {
  // OAuth-токен доступа xro_ (Claude, ChatGPT, Grok): привязан к ключу, проверка в mcp-oauth.server.
  const token = bearerAccessToken(authorization);
  if (token) return (await import("./mcp-oauth.server")).authenticateAccessToken(token);
  const key = bearerApiKey(authorization);
  if (!key) return { ok: false, status: 401 };
  const hash = await hashApiKey(key);
  const { data, error } = await (await admin()).rpc("mcp_authenticate", {
    p_key_hash: hash,
    p_limit: MCP_RATE_LIMIT,
    p_window_seconds: MCP_RATE_WINDOW_SECONDS,
  });
  if (error) {
    console.error("mcp auth failed", error.code ?? "error");
    return { ok: false, status: 503 };
  }
  const row = (Array.isArray(data) ? data[0] : data) as { user_id?: string; key_id?: string; allowed?: boolean } | null;
  if (!row?.user_id || !row.key_id) return { ok: false, status: 401 };
  if (!row.allowed) return { ok: false, status: 429 };
  return { ok: true, userId: row.user_id, keyId: row.key_id };
}

export async function authenticateApiKey(authorization: string | null): Promise<ApiKeyAuth> {
  const who = await rawAuth(authorization);
  if (!who.ok) return who;
  const s = await keyScopes(who.keyId, who.userId);
  if (!s) return { ok: false, status: 503 };
  if (s.expired) return { ok: false, status: 401 };
  return { ...who, scopes: s.scopes, actionsEnabled: s.actionsEnabled };
}
