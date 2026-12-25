/**
 * Подписки браузера на Web Push (таблица push_subscriptions, миграция 0113). Только сервер (service_role).
 */
import { PUSH_TABLE, vapidConfig, type NotifyLang } from "./video-ready-notify.server";

type Err = { code?: string | null } | null;
type Db = {
  from(table: string): {
    upsert(row: unknown, opts?: unknown): PromiseLike<{ error: Err }>;
    delete(): {
      eq(col: string, v: unknown): { eq(col: string, v: unknown): PromiseLike<{ error: Err }> };
    };
    select(cols: string): {
      eq(
        col: string,
        v: unknown,
      ): { eq(col: string, v: unknown): PromiseLike<{ data: unknown[] | null; error: Err }> };
    };
  };
};

async function db(): Promise<Db> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as Db;
}

export function pushPublicKey(): string | null {
  return vapidConfig()?.publicKey ?? null;
}

export type SubscriptionInput = {
  endpoint: string;
  p256dh: string;
  auth: string;
  lang: NotifyLang;
  userAgent: string | null;
};

export function parseSubscription(
  raw: unknown,
  userAgent: string | null,
): SubscriptionInput | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const endpoint = typeof o["endpoint"] === "string" ? o["endpoint"].trim() : "";
  const keys = (o["keys"] && typeof o["keys"] === "object" ? o["keys"] : {}) as Record<
    string,
    unknown
  >;
  const p256dh = typeof keys["p256dh"] === "string" ? keys["p256dh"].trim() : "";
  const auth = typeof keys["auth"] === "string" ? keys["auth"].trim() : "";
  if (!/^https:\/\//.test(endpoint) || endpoint.length > 2048) return null;
  if (!/^[A-Za-z0-9_=-]{20,200}$/.test(p256dh) || !/^[A-Za-z0-9_=-]{8,100}$/.test(auth))
    return null;
  const lang: NotifyLang = o["lang"] === "en" ? "en" : "ru";
  return { endpoint, p256dh, auth, lang, userAgent: userAgent ? userAgent.slice(0, 400) : null };
}

export async function savePushSubscription(userId: string, s: SubscriptionInput): Promise<boolean> {
  const { error } = await (await db()).from(PUSH_TABLE).upsert(
    {
      user_id: userId,
      endpoint: s.endpoint,
      p256dh: s.p256dh,
      auth: s.auth,
      lang: s.lang,
      user_agent: s.userAgent,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "endpoint" },
  );
  if (error) {
    console.error("push subscription save failed", error.code ?? "");
    return false;
  }
  return true;
}

export async function removePushSubscription(userId: string, endpoint: string): Promise<boolean> {
  const { error } = await (
    await db()
  )
    .from(PUSH_TABLE)
    .delete()
    .eq("user_id", userId)
    .eq("endpoint", endpoint);
  return !error;
}

export async function hasPushSubscription(userId: string, endpoint: string): Promise<boolean> {
  const { data, error } = await (
    await db()
  )
    .from(PUSH_TABLE)
    .select("endpoint")
    .eq("user_id", userId)
    .eq("endpoint", endpoint);
  return !error && Boolean(data?.length);
}
