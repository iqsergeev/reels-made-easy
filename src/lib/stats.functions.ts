import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { buildStats, parseStatsPeriod, type StatsResult } from "./stats";

export type GetStatsResult = ({ ok: true } & StatsResult) | { ok: false; error: "load" };

/**
 * «Статистика»: всё для экрана одним запросом - ролики, просмотры, кодовые слова, комментарии,
 * сравнение с прошлым периодом, разбивка по соцсетям и воронка.
 * Метрики берём из кэша public.post_stats; строки старше часа сначала обновляем из Zernio (ключ - только тут).
 */
export const getStats = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ periodDays: z.number().int().optional() }).parse(d ?? {}),
  )
  .handler(async ({ data, context }): Promise<GetStatsResult> => {
    const { loadPublishedPosts, loadStatsRows, refreshStaleStats } = await import("./stats.server");
    const db = context.supabase as unknown as SupabaseClient;
    const now = new Date();
    const periodDays = parseStatsPeriod(data.periodDays);

    const posts = await loadPublishedPosts(db, now);
    if (!posts) return { ok: false, error: "load" };
    const ids = [...new Set(posts.map((p) => p.zernioPostId))];
    let rows = (await loadStatsRows(db, ids)) ?? [];

    const key = process.env["ZERNIO_API_KEY"];
    if (key && posts.length) {
      try {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const fresh = await refreshStaleStats({
          admin: supabaseAdmin as unknown as SupabaseClient,
          key,
          userId: context.userId,
          posts,
          rows,
          now,
        });
        if (fresh.length) {
          const byKey = new Map(rows.map((r) => [`${r.zernio_post_id}:${r.platform}`, r]));
          for (const r of fresh) byKey.set(`${r.zernio_post_id}:${r.platform}`, r);
          rows = [...byKey.values()];
        }
      } catch (e) {
        console.error("stats refresh failed", e instanceof Error ? e.message : "unknown");
      }
    }

    return { ok: true, ...buildStats({ periodDays, now, posts, rows }) };
  });
