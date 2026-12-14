/**
 * Синхронизация TikTok для списка «Аккаунты» (1.474).
 * Аккаунты TikTok, подключённые в профиле Zernio самого пользователя, могли не попасть в кабинет:
 * список читает только нашу базу. Здесь по СОБСТВЕННОМУ ключу пользователя (ключ сайта не используется)
 * читаем аккаунты TikTok его профиля и дописываем недостающие в social_accounts и profiles.
 * В Zernio ничего не создаём, не подключаем и не отключаем. Instagram здесь не трогаем.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export type TiktokSyncResult = {
  /** Сколько аккаунтов TikTok добавили в кабинет. */
  added: number;
  /** Хотя бы один аккаунт TikTok из профиля уже записан за другим пользователем xReels. */
  foreign: boolean;
};

export async function syncTiktokAccounts(userId: string): Promise<TiktokSyncResult> {
  const none = { added: 0, foreign: false };
  const { zernioKeyOf } = await import("./zernio-key.server");
  const key = await zernioKeyOf(userId);
  if (!key) return none;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const admin = supabaseAdmin as unknown as SupabaseClient;
  const { data: row } = await admin
    .from("profiles")
    .select("zernio_profile_id")
    .eq("user_id", userId)
    .maybeSingle();
  const profileId = (row as { zernio_profile_id?: string | null } | null)?.zernio_profile_id ?? "";
  // Профиля ещё нет - ничего не создаём, синхронизировать нечего.
  if (!profileId) return none;
  const { profileTiktokAccounts } = await import("./zernio.server");
  let remote;
  try {
    remote = await profileTiktokAccounts(key, profileId);
  } catch (e) {
    console.error(
      "tiktok sync read failed",
      e instanceof Error ? e.message.slice(0, 120) : "error",
    );
    return none;
  }
  if (remote.length === 0) return none;
  const { loadSocialAccounts, saveConnectedAccount } = await import("./social-accounts.server");
  const { items } = await loadSocialAccounts(admin, userId);
  const mine = new Set(items.filter((i) => i.platform === "tiktok").map((i) => i.id));
  let added = 0;
  let foreign = false;
  for (const acc of remote) {
    if (mine.has(acc.id)) continue;
    // Тот же TikTok может быть основным у другого пользователя ещё со старой схемы (только profiles).
    const { data: others } = await admin
      .from("profiles")
      .select("user_id")
      .eq("zernio_tiktok_account_id", acc.id)
      .neq("user_id", userId)
      .limit(1);
    if (Array.isArray(others) && others.length > 0) {
      foreign = true;
      continue;
    }
    const { data: owner } = await admin
      .from("social_accounts")
      .select("user_id")
      .eq("zernio_account_id", acc.id)
      .maybeSingle();
    const ownerId = (owner as { user_id?: string } | null)?.user_id;
    if (ownerId && ownerId !== userId) {
      foreign = true;
      continue;
    }
    const res = await saveConnectedAccount(admin, userId, {
      platform: "tiktok",
      id: acc.id,
      username: acc.username || acc.displayName,
    });
    if (res === "ok") {
      added += 1;
      mine.add(acc.id);
    }
  }
  return { added, foreign };
}
