import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { fallbackBrief, type InferredBrief } from "./brief-infer";
import {
  connectReturnUrl,
  instagramContext,
  isAllowedOrigin,
  summarizeDemographics,
} from "./instagram-connect";

/**
 * «Подключить Instagram» через Zernio. Пароль человек вводит только на странице
 * Instagram/Zernio. Подключение не требует оплаты: публикация в Zernio
 * закрыта опцией автопубликации (publishOutputs).
 */
export const startInstagramConnect = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        origin: z.string().max(200),
        from: z.enum(["onboard", "profile", "calendar", "studio"]).default("onboard"),
        /** facebook - вход через Facebook (нужен для музыки из каталога Instagram). */
        loginMethod: z.enum(["instagram", "facebook"]).default("instagram"),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    if (!isAllowedOrigin(data.origin)) return { ok: false as const, error: "bad_origin" };
    const key = process.env["ZERNIO_API_KEY"];
    if (!key) return { ok: false as const, error: "not_configured" };
    const { ensureUserProfile, instagramConnectUrl } = await import("./zernio.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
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
      const url = await instagramConnectUrl(key, profileId, connectReturnUrl(data.origin, data.from), data.loginMethod);
      return { ok: true as const, url };
    } catch (e) {
      console.error("instagram connect failed", e instanceof Error ? e.message : e);
      return { ok: false as const, error: "unavailable" };
    }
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
      const key = process.env["ZERNIO_API_KEY"];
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
      const { error } = await supabaseAdmin
        .from("profiles")
        .update({
          zernio_account_id: account.id,
          instagram_username: account.username.slice(0, 60) || null,
          instagram_connected_at: new Date().toISOString(),
        })
        .eq("user_id", context.userId);
      if (error) console.error("save instagram account failed", error.message);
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

/**
 * Отключает Instagram в профиле: снимает id аккаунта и @username.
 * Профиль Zernio оставляем, чтобы подключить заново было проще.
 * Уже созданные в Zernio отложенные посты не отменяем.
 */
export const disconnectInstagram = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("profiles")
      .update({
        zernio_account_id: null,
        instagram_username: null,
        instagram_connected_at: null,
      })
      .eq("user_id", context.userId);
    if (error) {
      console.error("instagram disconnect failed", error.message);
      return { ok: false as const, error: "Не получилось отключить Instagram. Попробуй ещё раз." };
    }
    return { ok: true as const };
  });
