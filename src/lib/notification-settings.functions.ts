import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  mergeNotificationPrefs,
  parseNotificationPrefs,
  sanitizeNotificationPrefs,
  type NotificationPrefs,
} from "./notification-prefs";

export type NotificationSettingsView = {
  prefs: NotificationPrefs;
  email: string | null;
  telegramLinked: boolean;
  telegramBot: string;
};

type AdminLike = {
  from(table: string): {
    select(cols: string): {
      eq(
        col: string,
        v: string,
      ): { maybeSingle(): PromiseLike<{ data: { settings?: unknown } | null; error: unknown }> };
    };
    update(row: Record<string, unknown>): {
      eq(col: string, v: string): PromiseLike<{ error: unknown }>;
    };
  };
};

async function admin(): Promise<AdminLike> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as AdminLike;
}

function claimEmail(claims: unknown): string | null {
  const email = (claims as { email?: unknown } | null)?.email;
  return typeof email === "string" && email ? email : null;
}

/** Настройки уведомлений текущего пользователя. */
export const getNotificationSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<NotificationSettingsView> => {
    const db = await admin();
    const { data } = await db
      .from("profiles")
      .select("settings")
      .eq("user_id", context.userId)
      .maybeSingle();
    let telegramLinked = false;
    let telegramBot = "x_reels_bot";
    try {
      const { telegramConfig } = await import("./telegram/config.server");
      const cfg = telegramConfig();
      if (cfg) {
        telegramBot = cfg.username;
        const { adminDb, linkByUser } = await import("./telegram/store.server");
        telegramLinked = Boolean(await linkByUser(await adminDb(), context.userId));
      }
    } catch {
      telegramLinked = false;
    }
    return {
      prefs: parseNotificationPrefs(data?.settings),
      email: claimEmail(context.claims),
      telegramLinked,
      telegramBot,
    };
  });

/** Сохраняет настройки уведомлений в profiles.settings, не трогая остальные настройки профиля. */
export const saveNotificationSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => d)
  .handler(async ({ data, context }): Promise<{ ok: boolean; prefs: NotificationPrefs }> => {
    const prefs = sanitizeNotificationPrefs(data);
    if (!prefs) return { ok: false, prefs: parseNotificationPrefs(null) };
    const db = await admin();
    const { data: row, error: readError } = await db
      .from("profiles")
      .select("settings")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (readError) return { ok: false, prefs };
    const settings = mergeNotificationPrefs(row?.settings, prefs);
    const { error } = await db.from("profiles").update({ settings }).eq("user_id", context.userId);
    if (error) {
      console.error("notification settings save failed");
      return { ok: false, prefs };
    }
    return { ok: true, prefs };
  });
