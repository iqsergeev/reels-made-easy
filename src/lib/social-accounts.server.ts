/** Несколько аккаунтов Instagram и TikTok: чтение и запись public.social_accounts. Только сервер, админ-клиент. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { hasActiveSubscription } from "./subscription";
import {
  canAddAccount,
  isMultiAccountPlatform,
  nextPrimary,
  toAccountItems,
  withLegacyAccounts,
  type MultiAccountPlatform,
  type PublishAccount,
  type SocialAccountItem,
  type SocialAccountRow,
} from "./social-accounts";

type ErrorLike = { code?: string | null; message?: string | null } | null | undefined;

function missing(error: ErrorLike): boolean {
  if (!error) return false;
  return (
    ["PGRST205", "42P01", "PGRST204", "42703"].includes(error.code ?? "") ||
    /relation .* does not exist|could not find the table|column .* does not exist/i.test(
      error.message ?? "",
    )
  );
}

type ProfileLinks = {
  zernio_account_id: string | null;
  instagram_username: string | null;
  zernio_tiktok_account_id: string | null;
  tiktok_username: string | null;
};

async function loadProfileLinks(
  admin: SupabaseClient,
  userId: string,
): Promise<ProfileLinks | null> {
  const { data, error } = await admin
    .from("profiles")
    .select("zernio_account_id, instagram_username, zernio_tiktok_account_id, tiktok_username")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    if (!missing(error)) console.error("social links load failed", error.message);
    return null;
  }
  return (data as ProfileLinks | null) ?? null;
}

/**
 * Все аккаунты Instagram и TikTok человека. persistable=false - миграции 0046 ещё нет:
 * показываем только основной аккаунт из profiles, «Подключить ещё» нет.
 */
export async function loadSocialAccounts(
  admin: SupabaseClient,
  userId: string,
): Promise<{ items: SocialAccountItem[]; persistable: boolean }> {
  const links = await loadProfileLinks(admin, userId);
  const legacy = {
    instagram: links?.zernio_account_id
      ? { id: links.zernio_account_id, username: links.instagram_username }
      : null,
    tiktok: links?.zernio_tiktok_account_id
      ? { id: links.zernio_tiktok_account_id, username: links.tiktok_username }
      : null,
  };
  const primary = { instagram: legacy.instagram?.id ?? null, tiktok: legacy.tiktok?.id ?? null };
  const { data, error } = await admin
    .from("social_accounts")
    .select("platform, zernio_account_id, username, autopilot, connected_at")
    .eq("user_id", userId);
  if (error) {
    if (!missing(error)) console.error("social accounts load failed", error.message);
    return { items: withLegacyAccounts([], legacy), persistable: false };
  }
  const items = toAccountItems((data ?? []) as SocialAccountRow[], primary);
  return { items: withLegacyAccounts(items, legacy), persistable: true };
}

/** Подписка активна или это владелец (user_features.is_admin): тогда аккаунтов сколько угодно. */
export async function multiAccountAllowed(admin: SupabaseClient, userId: string): Promise<boolean> {
  const { data } = await admin
    .from("profiles")
    .select("subscription_status, subscription_expires_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (
    hasActiveSubscription(
      (data as { subscription_status: string; subscription_expires_at: string | null } | null) ??
        null,
    )
  )
    return true;
  const { data: feat, error } = await admin
    .from("user_features")
    .select("is_admin")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) return false;
  return Boolean((feat as { is_admin?: boolean } | null)?.is_admin);
}

function primaryPatch(
  platform: MultiAccountPlatform,
  account: { id: string; username: string } | null,
) {
  const id = account?.id ?? null;
  const name = account ? account.username.slice(0, 60) || null : null;
  const at = account ? new Date().toISOString() : null;
  if (platform === "tiktok")
    return { zernio_tiktok_account_id: id, tiktok_username: name, tiktok_connected_at: at };
  return { zernio_account_id: id, instagram_username: name, instagram_connected_at: at };
}

export type SaveAccountResult = "ok" | "limit" | "error";

/**
 * Сохраняет подключённый аккаунт. Лимит проверяем здесь: без подписки - один аккаунт на сеть
 * (переподключение того же аккаунта лимит не тратит). Первый аккаунт сети становится основным.
 */
export async function saveConnectedAccount(
  admin: SupabaseClient,
  userId: string,
  account: { platform: MultiAccountPlatform; id: string; username: string },
): Promise<SaveAccountResult> {
  const { items, persistable } = await loadSocialAccounts(admin, userId);
  const same = items.filter((item) => item.platform === account.platform);
  const already = same.some((item) => item.id === account.id);
  if (!already) {
    const allowed = await multiAccountAllowed(admin, userId);
    if (!canAddAccount({ active: allowed, count: same.length })) return "limit";
  }
  const primary = same.find((item) => item.primary) ?? null;
  const becomesPrimary = !primary || primary.id === account.id;
  if (persistable) {
    const { data: owner } = await admin
      .from("social_accounts")
      .select("user_id")
      .eq("zernio_account_id", account.id)
      .maybeSingle();
    const ownerId = (owner as { user_id?: string } | null)?.user_id;
    // Аккаунт Zernio лежит в профиле этого человека (проверено до вызова); чужую строку не трогаем.
    if (ownerId && ownerId !== userId) return "error";
    const row = {
      user_id: userId,
      platform: account.platform,
      zernio_account_id: account.id,
      username: account.username.slice(0, 60) || null,
    };
    const { error } = ownerId
      ? await admin
          .from("social_accounts")
          .update({ username: row.username })
          .eq("zernio_account_id", account.id)
          .eq("user_id", userId)
      : await admin.from("social_accounts").insert(row);
    if (error) {
      console.error("save social account failed", error.message);
      return "error";
    }
    if (ownerId && row.username && account.platform === "instagram") {
      // Автоматизации привязаны к стабильному ID: обновляем только подпись.
      try {
        await admin
          .from("keyword_bots")
          .update({ account_username: row.username })
          .eq("user_id", userId)
          .eq("zernio_account_id", account.id);
      } catch {
        /* подпись подтянется при открытии списка */
      }
    }
  } else if (!becomesPrimary) {
    // До миграции можно держать только один аккаунт сети.
    return "limit";
  }
  if (becomesPrimary) {
    const { error } = await admin
      .from("profiles")
      .update(primaryPatch(account.platform, { id: account.id, username: account.username }))
      .eq("user_id", userId);
    if (error) {
      console.error("save primary account failed", error.message);
      return "error";
    }
  }
  return "ok";
}

/**
 * Убирает аккаунт из кабинета (в Zernio его уже отключили). Если он был основным -
 * основным становится самый старый из оставшихся.
 */
export async function removeConnectedAccount(
  admin: SupabaseClient,
  userId: string,
  platform: MultiAccountPlatform,
  accountId: string,
): Promise<boolean> {
  const { items, persistable } = await loadSocialAccounts(admin, userId);
  const target = items.find((item) => item.id === accountId && item.platform === platform);
  if (!target) return true;
  if (persistable) {
    const { error } = await admin
      .from("social_accounts")
      .delete()
      .eq("user_id", userId)
      .eq("zernio_account_id", accountId);
    if (error) {
      console.error("remove social account failed", error.message);
      return false;
    }
  }
  if (target.primary) {
    const next = nextPrimary(items, platform, accountId);
    const { error } = await admin
      .from("profiles")
      .update(primaryPatch(platform, next ? { id: next.id, username: next.username } : null))
      .eq("user_id", userId);
    if (error) {
      console.error("promote primary account failed", error.message);
      return false;
    }
  }
  return true;
}

/** Включает или выключает автопилот для одного аккаунта. */
export async function setAccountAutopilot(
  admin: SupabaseClient,
  userId: string,
  accountId: string,
  on: boolean,
): Promise<boolean> {
  const { data, error } = await admin
    .from("social_accounts")
    .update({ autopilot: on })
    .eq("user_id", userId)
    .eq("zernio_account_id", accountId)
    .select("zernio_account_id");
  if (error) {
    if (!missing(error)) console.error("account autopilot failed", error.message);
    return false;
  }
  return Boolean(data?.length);
}

/** Аккаунт этой сети у человека или null (чужие id сюда не проходят). */
export async function ownAccount(
  admin: SupabaseClient,
  userId: string,
  accountId: string,
): Promise<SocialAccountItem | null> {
  const { items } = await loadSocialAccounts(admin, userId);
  return (
    items.find((item) => item.id === accountId && isMultiAccountPlatform(item.platform)) ?? null
  );
}

/**
 * Все аккаунты, в которые человек может публиковать: Instagram и TikTok из social_accounts
 * (основной отмечен primary) и страница Facebook из profiles. Только его собственные id.
 */
export async function loadOwnPublishAccounts(
  admin: SupabaseClient,
  userId: string,
): Promise<{
  accounts: (PublishAccount & { autopilot: boolean; username: string })[];
  facebook: string | null;
}> {
  const { items } = await loadSocialAccounts(admin, userId);
  const { data, error } = await admin
    .from("profiles")
    .select("zernio_facebook_account_id")
    .eq("user_id", userId)
    .maybeSingle();
  const facebook = error
    ? null
    : ((data as { zernio_facebook_account_id?: string | null } | null)
        ?.zernio_facebook_account_id ?? null);
  const accounts: (PublishAccount & { autopilot: boolean; username: string })[] = items.map(
    (item) => ({
      platform: item.platform,
      id: item.id,
      primary: item.primary,
      autopilot: item.autopilot,
      username: item.username,
    }),
  );
  if (facebook)
    accounts.push({
      platform: "facebook",
      id: facebook,
      primary: true,
      autopilot: false,
      username: "",
    });
  return { accounts, facebook };
}
