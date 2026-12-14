import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { TiktokSyncResult } from "./tiktok-sync.server";

/** Экран «Аккаунты» открыт: дописать TikTok из профиля Zernio пользователя, если его нет в кабинете. */
export const syncTiktokAccounts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<TiktokSyncResult> => {
    const { syncTiktokAccounts } = await import("./tiktok-sync.server");
    return syncTiktokAccounts(context.userId);
  });
