/** Доплата за аккаунт автопубликации: настройки и доступ (только сервер, админ-клиент). */
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  ADDON_CONFIG_OFF,
  parseAddonConfig,
  publishAccess,
  addonEnforced,
  type AddonConfig,
  type AddonRow,
  type PublishAccess,
} from "./account-addons";
import type { PublishNetwork } from "./publish-targets";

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

/** Строка app_settings.account_addon. Нет таблицы, строки или сбой - выключено (как раньше). */
export async function loadAddonConfig(admin: SupabaseClient): Promise<AddonConfig> {
  try {
    const { data, error } = await admin
      .from("app_settings")
      .select("value")
      .eq("key", "account_addon")
      .maybeSingle();
    if (error) {
      if (!missing(error)) console.error("addon config load failed", error.message);
      return ADDON_CONFIG_OFF;
    }
    return parseAddonConfig((data as { value?: unknown } | null)?.value);
  } catch {
    return ADDON_CONFIG_OFF;
  }
}

/** Владелец (флаг is_admin в user_features) публикует без доплаты - для тестов. */
export async function isAddonOwner(admin: SupabaseClient, userId: string): Promise<boolean> {
  const { data, error } = await admin
    .from("user_features")
    .select("is_admin")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) return false;
  return Boolean((data as { is_admin?: boolean } | null)?.is_admin);
}

export async function loadAddonRows(
  admin: SupabaseClient,
  userId: string,
): Promise<AddonRow[] | null> {
  const { data, error } = await admin
    .from("account_addons")
    .select("id, platform, zernio_account_id, source, status, expires_at")
    .eq("user_id", userId);
  if (error) {
    if (!missing(error)) console.error("addon rows load failed", error.message);
    return null;
  }
  return (data as AddonRow[] | null) ?? [];
}

/**
 * Доступ к публикации по каждой подключённой сети. Если строки доплат не прочитались -
 * публикацию не закрываем (лучше пропустить проверку, чем отрезать оплативших).
 */
export async function loadPublishAccess(
  admin: SupabaseClient,
  userId: string,
  ids: Partial<Record<PublishNetwork, string | null>>,
  configIn?: AddonConfig,
  extraIds: string[] = [],
): Promise<PublishAccess & { config: AddonConfig }> {
  const config = configIn ?? (await loadAddonConfig(admin));
  if (!addonEnforced(config))
    return { ...publishAccess({ config, isOwner: false, rows: [], ids, extraIds }), config };
  const [isOwner, rows] = await Promise.all([
    isAddonOwner(admin, userId),
    loadAddonRows(admin, userId),
  ]);
  if (rows === null)
    return {
      ...publishAccess({ config: ADDON_CONFIG_OFF, isOwner, rows: [], ids, extraIds }),
      enforced: true,
      config,
    };
  return { ...publishAccess({ config, isOwner, rows, ids, extraIds }), config };
}
