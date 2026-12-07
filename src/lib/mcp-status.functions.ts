import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MCP_SERVER_URL } from "./api-keys";

/**
 * Статус MCP для бейджа в чате и раздела «Подключить MCP».
 * Сервер пишет api_keys.last_used_at на каждый запрос к /mcp (и по ключу xr_, и по OAuth-токену xro_),
 * поэтому «подключено» = есть живой ключ, которым уже пользовались. Имя клиента - из OAuth-клиента
 * последнего токена этого ключа (если подключали через вход xReels), иначе - название ключа.
 * live: true - ещё и живой запрос к https://xreels.one/mcp (без ключа ждём 401 - значит сервер отвечает).
 */
export type McpStatus = {
  ok: boolean;
  connected: boolean;
  lastUsedAt: string | null;
  client: string | null;
  keys: number;
  reachable: boolean | null;
};

type KeyRow = { id: string; name: string | null; last_used_at: string | null };

async function ping(): Promise<boolean> {
  try {
    const res = await fetch(MCP_SERVER_URL, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
      signal: AbortSignal.timeout(5000),
    });
    return res.status === 401 || res.ok;
  } catch {
    return false;
  }
}

export const getMcpStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ live: z.boolean().default(false) }).parse(d ?? {}))
  .handler(async ({ data, context }): Promise<McpStatus> => {
    const reachableP = data.live ? ping() : Promise.resolve(null);
    const { data: rows, error } = await (context.supabase as unknown as SupabaseClient)
      .from("api_keys")
      .select("id, name, last_used_at")
      .eq("user_id", context.userId)
      .is("revoked_at", null)
      .order("last_used_at", { ascending: false, nullsFirst: false })
      .limit(20);
    if (error) return { ok: false, connected: false, lastUsedAt: null, client: null, keys: 0, reachable: await reachableP };
    const keys = (rows ?? []) as KeyRow[];
    const used = keys.find((k) => k.last_used_at);
    let client: string | null = null;
    if (used) {
      try {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const db = supabaseAdmin as unknown as SupabaseClient;
        const { data: tok } = await db
          .from("mcp_oauth_tokens")
          .select("client_id")
          .eq("api_key_id", used.id)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        const clientId = (tok as { client_id?: string } | null)?.client_id;
        if (clientId) {
          const { data: cl } = await db.from("mcp_oauth_clients").select("client_name").eq("client_id", clientId).maybeSingle();
          client = ((cl as { client_name?: string } | null)?.client_name ?? "").trim() || null;
        }
      } catch {
        /* имя клиента не обязательно */
      }
      if (!client && used.name && used.name !== "MCP") client = used.name;
    }
    return {
      ok: true,
      connected: Boolean(used),
      lastUsedAt: used?.last_used_at ?? null,
      client,
      keys: keys.length,
      reachable: await reachableP,
    };
  });
