import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { canAddAccount } from "./social-accounts";
import { fallbackBrief, type InferredBrief } from "./brief-infer";
import {
  connectReturnUrl,
  instagramContext,
  isAllowedOrigin,
  summarizeDemographics,
} from "./instagram-connect";

/**
 * «Подключить Instagram» или Facebook. Пароль человек вводит только на странице
 * самой сети (headless OAuth, без экрана Zernio). Подключение не требует оплаты:
 * публикация закрыта опцией автопубликации (publishOutputs).
 */
export const startInstagramConnect = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        origin: z.string().max(200),
        from: z.enum(["onboard", "profile", "calendar", "studio", "modules"]).default("onboard"),
        /** facebook - вход через Facebook (нужен для музыки из каталога Instagram). */
        loginMethod: z.enum(["instagram", "facebook"]).default("instagram"),
        /** facebook - страница Facebook (выбор страницы показываем сами), tiktok - аккаунт TikTok. */
        platform: z.enum(["instagram", "facebook", "tiktok"]).default("instagram"),
        /** «Подключить ещё» (0046): ещё один аккаунт той же сети - только с подпиской. */
        another: z.boolean().default(false),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    if (!isAllowedOrigin(data.origin)) return { ok: false as const, error: "bad_origin" };
    const { zernioKeyOf } = await import("./zernio-key.server");
    const key = await zernioKeyOf(context.userId);
    // Нет ключа: свой ключ Zernio ещё не вставлен (владельцу всегда подходит общий ключ сайта).
    if (!key) return { ok: false as const, error: "no_key" };
    const { ensureUserProfile, connectUrl, ConnectUrlError } = await import("./zernio.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (data.platform !== "facebook") {
      const { loadSocialAccounts, multiAccountAllowed } = await import("./social-accounts.server");
      const admin = supabaseAdmin as unknown as SupabaseClient;
      const { items, persistable } = await loadSocialAccounts(admin, context.userId);
      const count = items.filter((item) => item.platform === data.platform).length;
      if (count > 0 && data.another) {
        if (!persistable) return { ok: false as const, error: "multi_paid" };
        const allowed = await multiAccountAllowed(admin, context.userId);
        if (!canAddAccount({ active: allowed, count })) return { ok: false as const, error: "multi_paid" };
      }
    }
    try {
      const { data: row } = await supabaseAdmin
        .from("profiles")
        .select("zernio_profile_id")
        .eq("user_id", context.userId)
        .maybeSingle();
      let profileId = row?.zernio_profile_id ?? "";
      if (!profileId) {
        profileId = await ensureUserProfile(key, context.userId);
        const { error } = await supabaseAdmin
          .from("profiles")
          .update({ zernio_profile_id: profileId })
          .eq("user_id", context.userId);
        if (error) console.error("save zernio profile failed", error.message);
      }
      const url = await connectUrl(
        key,
        data.platform,
        profileId,
        connectReturnUrl(data.origin, data.from),
        data.loginMethod,
        data.another,
      );
      return { ok: true as const, url };
    } catch (e) {
      console.error(`${data.platform} connect failed`, e instanceof Error ? e.message : e);
      if (e instanceof ConnectUrlError) return { ok: false as const, error: e.code };
      return { ok: false as const, error: "unavailable" };
    }
  });

const selectToken = z.string().min(1).max(8192);
const selectConnectInput = z.object({
  platform: z.enum(["instagram", "facebook"]),
  profileId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  tempToken: selectToken,
  connectToken: z.string().max(4096).optional(),
  userProfile: z.record(z.string(), z.unknown()).nullable().optional(),
  scopes: z.string().max(2000).nullable().optional(),
});

async function ownZernioProfileId(userId: string, profileId: string): Promise<boolean> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: row } = await supabaseAdmin
    .from("profiles")
    .select("zernio_profile_id")
    .eq("user_id", userId)
    .maybeSingle();
  return Boolean(row?.zernio_profile_id) && row!.zernio_profile_id === profileId;
}

/** Список страниц или аккаунтов после возврата с headless-OAuth. Токены страниц клиенту не отдаём. */
export const listConnectPages = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => selectConnectInput.parse(d))
  .handler(async ({ data, context }) => {
    const { zernioKeyOf } = await import("./zernio-key.server");
    const key = await zernioKeyOf(context.userId);
    if (!key) return { ok: false as const, error: "unavailable" as const };
    if (!(await ownZernioProfileId(context.userId, data.profileId))) {
      return { ok: false as const, error: "expired" as const };
    }
    const { listConnectChoices } = await import("./zernio.server");
    return listConnectChoices(key, {
      platform: data.platform,
      profileId: data.profileId,
      tempToken: data.tempToken,
      ...(data.connectToken ? { connectToken: data.connectToken } : {}),
    });
  });

/** Сохраняет выбранную страницу или аккаунт в профиле Zernio. */
export const selectConnectPage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    selectConnectInput
      .extend({
        pageId: z.string().regex(/^[A-Za-z0-9._-]{1,64}$/),
        origin: z.string().max(200),
        from: z.enum(["onboard", "profile", "calendar", "studio", "modules"]).default("profile"),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    if (!isAllowedOrigin(data.origin)) return { ok: false as const, error: "unavailable" as const };
    const { zernioKeyOf } = await import("./zernio-key.server");
    const key = await zernioKeyOf(context.userId);
    if (!key) return { ok: false as const, error: "unavailable" as const };
    if (!(await ownZernioProfileId(context.userId, data.profileId))) {
      return { ok: false as const, error: "expired" as const };
    }
    const { selectConnectChoice } = await import("./zernio.server");
    return selectConnectChoice(key, {
      platform: data.platform,
      profileId: data.profileId,
      pageId: data.pageId,
      tempToken: data.tempToken,
      redirectUrl: connectReturnUrl(data.origin, data.from),
      ...(data.connectToken ? { connectToken: data.connectToken } : {}),
      ...(data.userProfile ? { userProfile: data.userProfile } : {}),
      ...(data.scopes ? { scopes: data.scopes } : {}),
    });
  });

/**
 * Возврат с OAuth: проверяем, что аккаунт действительно в профиле Zernio этого
 * пользователя, сохраняем его и разбираем нишу по данным Instagram (имя, подписи
 * последних постов, аудитория). Синхронизация постов в Zernio идёт ~1,5 часа —
 * если постов ещё нет, разбираем по имени аккаунта. Ничего не блокирует.
 */
export const finishInstagramConnect = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        accountId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
        lang: z.enum(["ru", "en"]).default("ru"),
        infer: z.boolean().default(true),
      })
      .parse(d),
  )
  .handler(
    async ({
      data,
      context,
    }): Promise<
      | { ok: true; username: string; brief: InferredBrief | null; about: string; source: "ai" | "fallback" | "none" }
      | { ok: false; error: string }
    > => {
      const { zernioKeyOf } = await import("./zernio-key.server");
      const key = await zernioKeyOf(context.userId);
      if (!key) return { ok: false, error: "not_configured" };
      const zernio = await import("./zernio.server");
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: row } = await supabaseAdmin
        .from("profiles")
        .select("zernio_profile_id")
        .eq("user_id", context.userId)
        .maybeSingle();
      const profileId = row?.zernio_profile_id ?? "";
      if (!profileId) return { ok: false, error: "no_profile" };
      let account;
      try {
        account = await zernio.profileInstagramAccount(key, profileId, data.accountId);
      } catch (e) {
        console.error("instagram account lookup failed", e instanceof Error ? e.message : e);
        return { ok: false, error: "unavailable" };
      }
      if (!account) return { ok: false, error: "not_found" };
      const saved = await saveOrRelease(key, context.userId, profileId, "instagram", account);
      if (saved !== "ok") return { ok: false, error: saved === "limit" ? "multi_paid" : "unavailable" };
      if (!data.infer) return { ok: true, username: account.username, brief: null, about: "", source: "none" };

      const [captions, demographics] = await Promise.all([
        zernio.externalCaptions(key, account.id).catch(() => [] as string[]),
        zernio.instagramDemographics(key, account.id).catch(() => null),
      ]);
      const input = instagramContext({
        username: account.username,
        displayName: account.displayName,
        followers: account.followers,
        captions,
        demographics: summarizeDemographics(demographics),
      });
      const { aiBrief } = await import("./brief-ai.server");
      const brief = await aiBrief({ about: input.about, context: input.context, lang: data.lang });
      if (brief) return { ok: true, username: account.username, brief, about: input.about, source: "ai" };
      return {
        ok: true,
        username: account.username,
        brief: fallbackBrief(input.about, captions.join(" ")),
        about: input.about,
        source: "fallback",
      };
    },
  );

type SocialPlatform = "instagram" | "facebook" | "tiktok";

/**
 * Сохраняет аккаунт в кабинете (0046). Сверх лимита (без подписки - один на сеть) сразу
 * отключаем его в Zernio, чтобы лишний аккаунт не висел в профиле и не стоил денег.
 */
async function saveOrRelease(
  key: string,
  userId: string,
  profileId: string,
  platform: "instagram" | "tiktok",
  account: { id: string; username: string },
): Promise<"ok" | "limit" | "error"> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { saveConnectedAccount } = await import("./social-accounts.server");
  const res = await saveConnectedAccount(supabaseAdmin as unknown as SupabaseClient, userId, {
    platform,
    id: account.id,
    username: account.username,
  });
  if (res === "limit") {
    const { disconnectProfileAccount } = await import("./zernio.server");
    const released = await disconnectProfileAccount(key, profileId, account.id, platform);
    if (released === "failed") console.error(`${platform} over-limit release failed`);
  }
  return res;
}

/** Возврат с подключения TikTok: аккаунт должен лежать в профиле Zernio этого пользователя. */
export const finishTiktokConnect = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ accountId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/) }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: true; username: string } | { ok: false; error: string }> => {
    const { zernioKeyOf } = await import("./zernio-key.server");
    const key = await zernioKeyOf(context.userId);
    if (!key) return { ok: false, error: "not_configured" };
    const zernio = await import("./zernio.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row } = await supabaseAdmin
      .from("profiles")
      .select("zernio_profile_id")
      .eq("user_id", context.userId)
      .maybeSingle();
    const profileId = row?.zernio_profile_id ?? "";
    if (!profileId) return { ok: false, error: "no_profile" };
    let account;
    try {
      account = await zernio.profileAccount(key, profileId, data.accountId, "tiktok");
    } catch (e) {
      console.error("tiktok account lookup failed", e instanceof Error ? e.message : e);
      return { ok: false, error: "unavailable" };
    }
    if (!account) return { ok: false, error: "not_found" };
    const saved = await saveOrRelease(key, context.userId, profileId, "tiktok", account);
    if (saved !== "ok") return { ok: false, error: saved === "limit" ? "multi_paid" : "unavailable" };
    return { ok: true, username: account.username };
  });

/** Включает или выключает автопилот для одного аккаунта Instagram или TikTok. */
export const setSocialAccountAutopilot = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ accountId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/), on: z.boolean() }).parse(d),
  )
  .handler(async ({ data, context }): Promise<{ ok: boolean }> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { setAccountAutopilot } = await import("./social-accounts.server");
    return { ok: await setAccountAutopilot(supabaseAdmin as unknown as SupabaseClient, context.userId, data.accountId, data.on) };
  });

/** Поля связи сети в profiles: id аккаунта Zernio, имя (@username или название страницы), дата. */
function linkPatch(platform: SocialPlatform, account: { id: string; name: string } | null) {
  const id = account?.id ?? null;
  const name = account ? account.name.slice(0, platform === "facebook" ? 120 : 60) || null : null;
  const at = account ? new Date().toISOString() : null;
  if (platform === "facebook")
    return { zernio_facebook_account_id: id, facebook_page_name: name, facebook_connected_at: at };
  if (platform === "tiktok") return { zernio_tiktok_account_id: id, tiktok_username: name, tiktok_connected_at: at };
  return { zernio_account_id: id, instagram_username: name, instagram_connected_at: at };
}

async function saveLocalLink(userId: string, platform: SocialPlatform, account: { id: string; name: string } | null) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await supabaseAdmin.from("profiles").update(linkPatch(platform, account)).eq("user_id", userId);
  if (error) console.error(`save ${platform} link failed`, error.message);
  return !error;
}

/** Возврат с подключения страницы Facebook: аккаунт должен лежать в профиле Zernio этого пользователя. */
export const finishFacebookConnect = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ accountId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/) }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: true; pageName: string } | { ok: false; error: string }> => {
    const { zernioKeyOf } = await import("./zernio-key.server");
    const key = await zernioKeyOf(context.userId);
    if (!key) return { ok: false, error: "not_configured" };
    const zernio = await import("./zernio.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row } = await supabaseAdmin
      .from("profiles")
      .select("zernio_profile_id")
      .eq("user_id", context.userId)
      .maybeSingle();
    const profileId = row?.zernio_profile_id ?? "";
    if (!profileId) return { ok: false, error: "no_profile" };
    let account;
    try {
      account = await zernio.profileAccount(key, profileId, data.accountId, "facebook");
    } catch (e) {
      console.error("facebook account lookup failed", e instanceof Error ? e.message : e);
      return { ok: false, error: "unavailable" };
    }
    if (!account) return { ok: false, error: "not_found" };
    const pageName = account.displayName || account.username;
    if (!(await saveLocalLink(context.userId, "facebook", { id: account.id, name: pageName })))
      return { ok: false, error: "unavailable" };
    return { ok: true, pageName };
  });

/**
 * «Уже подключён»: Zernio не стал подключать заново (тот же аккаунт уже в профиле,
 * например Instagram через вход Facebook). Если в профиле ровно один аккаунт этой сети -
 * возвращаем локальную связь с ним, чтобы «Соцсети» показали его подключённым.
 */
export const relinkExistingAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ platform: z.enum(["instagram", "facebook"]) }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: true; name: string } | { ok: false }> => {
    const { zernioKeyOf } = await import("./zernio-key.server");
    const key = await zernioKeyOf(context.userId);
    if (!key) return { ok: false };
    const zernio = await import("./zernio.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row } = await supabaseAdmin
      .from("profiles")
      .select("zernio_profile_id")
      .eq("user_id", context.userId)
      .maybeSingle();
    const profileId = row?.zernio_profile_id ?? "";
    if (!profileId) return { ok: false };
    try {
      const account = await zernio.onlyProfileAccount(key, profileId, data.platform);
      if (!account) return { ok: false };
      const name = data.platform === "facebook" ? account.displayName || account.username : account.username;
      if (data.platform === "instagram") {
        if ((await saveOrRelease(key, context.userId, profileId, "instagram", account)) !== "ok") return { ok: false };
      } else if (!(await saveLocalLink(context.userId, data.platform, { id: account.id, name }))) return { ok: false };
      return { ok: true, name };
    } catch (e) {
      console.error("relink failed", e instanceof Error ? e.message : e);
      return { ok: false };
    }
  });

/** Состояние подключений из базы (лёгкий запрос: при возврате на вкладку после подключения). */
export const getSocialLinks = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row } = await supabaseAdmin
      .from("profiles")
      .select(
        "zernio_account_id, instagram_username, zernio_tiktok_account_id, tiktok_username, zernio_facebook_account_id, facebook_page_name",
      )
      .eq("user_id", context.userId)
      .maybeSingle();
    const { loadSocialAccounts } = await import("./social-accounts.server");
    const { items: accounts } = await loadSocialAccounts(supabaseAdmin as unknown as SupabaseClient, context.userId);
    return {
      instagram: row?.zernio_account_id ? { username: row.instagram_username ?? "" } : null,
      tiktok: row?.zernio_tiktok_account_id ? { username: row.tiktok_username ?? "" } : null,
      facebook: row?.zernio_facebook_account_id ? { pageName: row.facebook_page_name ?? "" } : null,
      /** Все аккаунты Instagram и TikTok (0046). */
      accounts,
    };
  });

const DISCONNECT_ERROR = {
  instagram: "Не получилось отключить Instagram. Попробуй ещё раз.",
  facebook: "Не получилось отключить Facebook. Попробуй ещё раз.",
  tiktok: "Не получилось отключить TikTok. Попробуй ещё раз.",
} as const;

/**
 * «Отключить»: сначала отключаем аккаунт в Zernio (только если он в профиле Zernio
 * этого пользователя), потом снимаем локальную связь. Если Zernio не ответил -
 * локальную связь оставляем и возвращаем ошибку. Профиль Zernio оставляем.
 * Уже созданные в Zernio отложенные посты не отменяем.
 */
export const disconnectSocial = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        platform: z.enum(["instagram", "facebook", "tiktok"]),
        /** Какой аккаунт сети отключить (0046). Без него - основной. */
        accountId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<{ ok: true } | { ok: false; error: string }> => {
    const fail = { ok: false as const, error: DISCONNECT_ERROR[data.platform] };
    if (data.platform !== "facebook") return disconnectMulti(context.userId, data.platform, data.accountId, fail);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row } = await supabaseAdmin
      .from("profiles")
      .select("zernio_profile_id, zernio_facebook_account_id")
      .eq("user_id", context.userId)
      .maybeSingle();
    const accountId = row?.zernio_facebook_account_id;
    const profileId = row?.zernio_profile_id ?? "";
    if (accountId && profileId) {
      const { zernioKeyOf } = await import("./zernio-key.server");
      const key = await zernioKeyOf(context.userId);
      if (!key) return fail;
      const { disconnectProfileAccount } = await import("./zernio.server");
      const res = await disconnectProfileAccount(key, profileId, accountId, data.platform);
      if (res === "failed") {
        console.error(`${data.platform} zernio disconnect failed`);
        return fail;
      }
    }
    return (await saveLocalLink(context.userId, data.platform, null)) ? { ok: true } : fail;
  });

/** «Отключить» один аккаунт Instagram или TikTok: в Zernio, потом в кабинете (основной переходит к следующему). */
async function disconnectMulti(
  userId: string,
  platform: "instagram" | "tiktok",
  accountIdIn: string | undefined,
  fail: { ok: false; error: string },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const admin = supabaseAdmin as unknown as SupabaseClient;
  const { loadSocialAccounts, removeConnectedAccount } = await import("./social-accounts.server");
  const { items } = await loadSocialAccounts(admin, userId);
  const mine = items.filter((item) => item.platform === platform);
  const target = accountIdIn ? mine.find((item) => item.id === accountIdIn) : (mine.find((item) => item.primary) ?? mine[0]);
  if (!target) return { ok: true };
  const { data: row } = await supabaseAdmin
    .from("profiles")
    .select("zernio_profile_id")
    .eq("user_id", userId)
    .maybeSingle();
  const profileId = row?.zernio_profile_id ?? "";
  if (profileId) {
    // Нет ключа (свой ключ удалён): в Zernio достучаться нечем, убираем аккаунт только в кабинете.
    const { zernioKeyOf } = await import("./zernio-key.server");
    const key = await zernioKeyOf(userId);
    if (key) {
      const { disconnectProfileAccount } = await import("./zernio.server");
      const res = await disconnectProfileAccount(key, profileId, target.id, platform);
      if (res === "failed") {
        console.error(`${platform} zernio disconnect failed`);
        return fail;
      }
    }
  }
  return (await removeConnectedAccount(admin, userId, platform, target.id)) ? { ok: true } : fail;
}

/** Старое имя: «Отключить» Instagram (теперь тоже отключает в Zernio). */
export const disconnectInstagram = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) =>
    disconnectMulti(context.userId, "instagram", undefined, { ok: false as const, error: DISCONNECT_ERROR.instagram }),
  );
