/**
 * Запись обращений клиентов к /mcp в mcp_client_usage (0074). Только service_role, на сервере.
 * Ошибка записи не влияет на ответ /mcp.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { bearerAccessToken } from "./api-keys";
import { sha256Hex } from "./mcp-oauth";
import { initializeClientInfo, resolveMcpClient, type McpUsageClient } from "./mcp-client-detect";

type OauthClient = { client_name?: string | null; redirect_uris?: readonly string[] | null };

async function admin(): Promise<SupabaseClient> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as SupabaseClient;
}

/** OAuth-клиент, выдавший токен доступа xro_ (по хешу токена). */
async function oauthClientForToken(db: SupabaseClient, token: string): Promise<OauthClient | null> {
  const { data: tok } = await db
    .from("mcp_oauth_tokens")
    .select("client_id")
    .eq("token_hash", await sha256Hex(token))
    .eq("kind", "access")
    .maybeSingle();
  const clientId = (tok as { client_id?: string } | null)?.client_id;
  if (!clientId) return null;
  const { data: cl } = await db.from("mcp_oauth_clients").select("client_name, redirect_uris").eq("client_id", clientId).maybeSingle();
  return (cl as OauthClient | null) ?? null;
}

export async function recordMcpClientUsage(input: {
  userId: string;
  authorization: string | null;
  body: unknown;
  userAgent: string | null;
}): Promise<void> {
  try {
    const db = await admin();
    const token = bearerAccessToken(input.authorization);
    const oauth = token ? await oauthClientForToken(db, token) : null;
    const found = resolveMcpClient({
      oauth,
      clientInfoName: initializeClientInfo(input.body),
      userAgent: input.userAgent,
    });
    const client: McpUsageClient = found?.client ?? "other";
    const by = found?.by ?? "";
    const now = new Date().toISOString();
    const { data: prev, error: readErr } = await db
      .from("mcp_client_usage")
      .select("requests, oauth, detected_by")
      .eq("user_id", input.userId)
      .eq("client", client)
      .maybeSingle();
    if (readErr) return;
    const p = prev as { requests?: number; oauth?: boolean; detected_by?: string } | null;
    const { error } = await db.from("mcp_client_usage").upsert(
      {
        user_id: input.userId,
        client,
        last_seen_at: now,
        oauth: Boolean(p?.oauth) || Boolean(oauth),
        detected_by: by || p?.detected_by || "",
        requests: (p?.requests ?? 0) + 1,
      },
      { onConflict: "user_id,client" },
    );
    if (error) console.error("mcp client usage write failed", error.code ?? "error");
  } catch {
    /* учёт клиента не должен ломать ответ /mcp */
  }
}
