/**
 * Проверка API-ключа MCP: только по хешу, одним вызовом service-role функции
 * mcp_authenticate (0070): ключ не отозван, лимит запросов на ключ в окне, last_used_at.
 * Сам ключ не логируем. Вместо ключа можно прислать OAuth-токен xro_ (0071).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { MCP_RATE_LIMIT, MCP_RATE_WINDOW_SECONDS, bearerAccessToken, bearerApiKey, hashApiKey } from "./api-keys";

export type ApiKeyAuth =
  | { ok: true; userId: string; keyId: string }
  | { ok: false; status: 401 | 429 | 503 };

export async function authenticateApiKey(authorization: string | null): Promise<ApiKeyAuth> {
  // OAuth-токен доступа xro_ (Claude, ChatGPT, Grok): привязан к ключу, проверка в mcp-oauth.server.
  const token = bearerAccessToken(authorization);
  if (token) return (await import("./mcp-oauth.server")).authenticateAccessToken(token);
  const key = bearerApiKey(authorization);
  if (!key) return { ok: false, status: 401 };
  const hash = await hashApiKey(key);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await (supabaseAdmin as unknown as SupabaseClient).rpc("mcp_authenticate", {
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
