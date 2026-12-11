/** Просмотры вышедших роликов для «Медиаплана» и «Моего контента»: только из кэша «Статистики», без новых запросов в Zernio. */
import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type ReelViewsResult =
  { ok: true; views: { zernioPostId: string; platform: string; views: number }[] } | { ok: false };

/**
 * Читает public.post_stats под RLS пользователя (только свои строки). Цифры, которых нет
 * (аналитика не подключена или ещё не пришла), не возвращаем - кабинет их не показывает.
 */
export const getReelViews = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({ postIds: z.array(z.string().regex(/^[A-Za-z0-9_-]{1,64}$/)).max(500) })
      .parse(d ?? { postIds: [] }),
  )
  .handler(async ({ data, context }): Promise<ReelViewsResult> => {
    const ids = [...new Set(data.postIds)];
    if (!ids.length) return { ok: true, views: [] };
    const { data: rows, error } = await (context.supabase as unknown as SupabaseClient)
      .from("post_stats")
      .select("zernio_post_id, platform, views, analytics_state")
      .in("zernio_post_id", ids);
    if (error) {
      console.error("reel views read failed", error.message);
      return { ok: false };
    }
    const views = (
      (rows ?? []) as Array<{
        zernio_post_id: string;
        platform: string;
        views: number | null;
        analytics_state: string;
      }>
    )
      .filter((r) => r.analytics_state === "ok" && typeof r.views === "number")
      .map((r) => ({
        zernioPostId: r.zernio_post_id,
        platform: r.platform,
        views: r.views as number,
      }));
    return { ok: true, views };
  });
