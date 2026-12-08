import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  MUSIC_QUERY_MAX,
  type MusicAccess,
  type MusicSearchResult,
} from "./instagram-music";

async function ownInstagram(userId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("profiles")
    .select("zernio_profile_id, zernio_account_id")
    .eq("user_id", userId)
    .maybeSingle();
  return { profileId: data?.zernio_profile_id ?? "", accountId: data?.zernio_account_id ?? "" };
}

/**
 * Музыка для Reels из каталога Instagram (через Zernio): без q - тренды, с q - поиск.
 * Только свой подключённый аккаунт. Аккаунт со входом через Instagram получает facebook_login.
 */
export const searchInstagramMusic = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ q: z.string().max(MUSIC_QUERY_MAX).default("") }).parse(d ?? {}),
  )
  .handler(async ({ data, context }): Promise<MusicSearchResult> => {
    const { zernioKeyOf } = await import("./zernio-key.server");
    const key = await zernioKeyOf(context.userId);
    if (!key) return { ok: false, error: "not_configured" };
    const { accountId } = await ownInstagram(context.userId);
    if (!accountId) return { ok: false, error: "no_account" };
    const { searchInstagramAudio } = await import("./zernio.server");
    const res = await searchInstagramAudio(key, accountId, data.q);
    if (!res.ok) console.error("instagram music search failed", res.error);
    return res;
  });

/**
 * Доступна ли музыка из каталога Instagram своему аккаунту (проба каталога, кэш 30 минут).
 * null - нет аккаунта или Zernio ответил чем-то кроме 200 / instagram_audio_requires_facebook_login.
 */
export const getInstagramMusicAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ fresh: z.boolean().default(false) }).parse(d ?? {}))
  .handler(async ({ data, context }): Promise<{ access: MusicAccess | null }> => {
    const { zernioKeyOf } = await import("./zernio-key.server");
    const key = await zernioKeyOf(context.userId);
    if (!key) return { access: null };
    const { accountId } = await ownInstagram(context.userId);
    if (!accountId) return { access: null };
    const { probeInstagramMusic } = await import("./zernio.server");
    try {
      return { access: await probeInstagramMusic(key, accountId, { fresh: data.fresh }) };
    } catch {
      return { access: null };
    }
  });
