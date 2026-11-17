import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  MUSIC_QUERY_MAX,
  type InstagramLoginMethod,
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
    const key = process.env["ZERNIO_API_KEY"];
    if (!key) return { ok: false, error: "not_configured" };
    const { accountId } = await ownInstagram(context.userId);
    if (!accountId) return { ok: false, error: "no_account" };
    const { searchInstagramAudio } = await import("./zernio.server");
    const res = await searchInstagramAudio(key, accountId, data.q);
    if (!res.ok) console.error("instagram music search failed", res.error);
    return res;
  });

/** Как подключён Instagram (вход через Instagram или Facebook). null - нет аккаунта или Zernio не ответил. */
export const getInstagramLoginMethod = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ method: InstagramLoginMethod | null }> => {
    const key = process.env["ZERNIO_API_KEY"];
    if (!key) return { method: null };
    const { profileId, accountId } = await ownInstagram(context.userId);
    if (!profileId || !accountId) return { method: null };
    const { instagramAccountLoginMethod } = await import("./zernio.server");
    try {
      return { method: await instagramAccountLoginMethod(key, profileId, accountId) };
    } catch {
      return { method: null };
    }
  });
