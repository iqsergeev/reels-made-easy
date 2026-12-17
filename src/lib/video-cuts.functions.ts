/** «Нарезка видео» в кабинете: запуск по ссылке, список задач с клипами, правка подписи и выбора. */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import { hasActiveSubscription } from "./subscription";
import {
  CUT_ACTIVE_JOBS,
  CUT_CAPTION_MAX,
  CUT_JOBS_PER_DAY,
  canonicalYoutubeUrl,
  cutClipFileName,
  parseYoutubeId,
  plainDashes,
  type VideoCutStatus,
} from "./video-cuts";

const BUCKET = "reel-ready-videos";
const SIGNED_URL_TTL = 3600;
const LIST_LIMIT = 10;

export type VideoCutClip = {
  id: string;
  sequence: number;
  startSec: number;
  endSec: number;
  caption: string;
  selected: boolean;
  url: string | null;
  downloadUrl: string | null;
  /** Клип в «Календаре» (0042): строка reel_batch_outputs. Пусто - ещё не ставили. */
  calendar: { outputId: string; scheduledFor: string | null; publishStatus: string } | null;
};

export type VideoCutJob = {
  id: string;
  status: VideoCutStatus;
  sourceUrl: string;
  title: string | null;
  createdAt: string;
  failCode: string | null;
  /** Служебная партия kind=cuts (0042): нужна publishOutputs. Пусто - клипы ещё не в календаре. */
  batchId: string | null;
  clips: VideoCutClip[];
};

export type StartVideoCutResult =
  | { ok: true; jobId: string }
  | { ok: false; error: "invalid_url" | "busy" | "daily_limit" | "save" | "subscription_required"; retryMs?: number };

/**
 * «Нарезка видео» только по подписке (решение владельца). Владелец и админы
 * (user_features.is_admin, как у доплаты за аккаунт) режут без подписки - для тестов.
 */
export async function canUseVideoCuts(
  db: SupabaseClient<Database>,
  userId: string,
): Promise<boolean> {
  const [profile, features] = await Promise.all([
    db
      .from("profiles")
      .select("subscription_status, subscription_expires_at")
      .eq("user_id", userId)
      .maybeSingle(),
    db.from("user_features").select("is_admin").eq("user_id", userId).maybeSingle(),
  ]);
  if (!features.error && features.data?.is_admin) return true;
  if (profile.error) return false;
  return hasActiveSubscription(profile.data ?? null);
}

export const startVideoCut = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ url: z.string().max(500) }).parse(d))
  .handler(async ({ data, context }): Promise<StartVideoCutResult> => {
    const id = parseYoutubeId(data.url);
    if (!id) return { ok: false, error: "invalid_url" };
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { canUseLegacyProduction } = await import("./production-launch.server");
    if (!(await canUseVideoCuts(db, context.userId)) || !(await canUseLegacyProduction(context.userId)))
      return { ok: false, error: "subscription_required" };
    const { count: active, error: activeError } = await db
      .from("video_cut_jobs")
      .select("id", { count: "exact", head: true })
      .eq("user_id", context.userId)
      .in("status", ["queued", "processing"]);
    if (activeError) {
      console.error("video cut count failed", activeError.message);
      return { ok: false, error: "save" };
    }
    if ((active ?? 0) >= CUT_ACTIVE_JOBS) return { ok: false, error: "busy" };
    const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const { count: today } = await db
      .from("video_cut_jobs")
      .select("id", { count: "exact", head: true })
      .eq("user_id", context.userId)
      .gte("created_at", since);
    if ((today ?? 0) >= CUT_JOBS_PER_DAY) {
      // Окно скользящее (24 ч): место освободится, когда выйдет из окна нужная по счёту старая сборка.
      const { data: olds } = await db
        .from("video_cut_jobs")
        .select("created_at")
        .eq("user_id", context.userId)
        .gte("created_at", since)
        .order("created_at", { ascending: true })
        .limit(today ?? CUT_JOBS_PER_DAY);
      const list = (olds ?? []) as { created_at: string }[];
      const edge = list[Math.max(0, list.length - CUT_JOBS_PER_DAY)];
      const freeAt = edge ? Date.parse(edge.created_at) + 24 * 3600 * 1000 : Number.NaN;
      const retryMs = Number.isFinite(freeAt) ? Math.max(60000, freeAt - Date.now()) : undefined;
      return { ok: false, error: "daily_limit", ...(retryMs ? { retryMs } : {}) };
    }
    const { data: row, error } = await db
      .from("video_cut_jobs")
      .insert({ user_id: context.userId, source_url: canonicalYoutubeUrl(id), video_id: id })
      .select("id")
      .single();
    if (error || !row) {
      console.error("video cut insert failed", error?.message);
      return { ok: false, error: "save" };
    }
    return { ok: true, jobId: row.id };
  });

export const listVideoCuts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ jobs: VideoCutJob[] }> => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: jobs, error } = await db
      .from("video_cut_jobs")
      .select("id, status, source_url, title, created_at, stats, batch_id")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(LIST_LIMIT);
    if (error) {
      console.error("video cuts read failed", error.message);
      return { jobs: [] };
    }
    const ids = (jobs ?? []).map((j) => j.id);
    const { data: clips } = ids.length
      ? await db
          .from("video_cut_clips")
          .select("id, job_id, sequence, start_sec, end_sec, caption, selected, object_path, output_id")
          .eq("user_id", context.userId)
          .in("job_id", ids)
          .order("sequence")
      : { data: [] };
    const paths = (clips ?? []).map((c) => c.object_path);
    const bucket = db.storage.from(BUCKET);
    const view = paths.length ? await bucket.createSignedUrls(paths, SIGNED_URL_TTL) : { data: [] };
    const viewUrl = new Map((view.data ?? []).map((s) => [s.path, s.signedUrl]));
    const outputIds = (clips ?? []).map((c) => c.output_id).filter((v): v is string => Boolean(v));
    const outputById = new Map<string, { scheduled_for: string | null; publish_status: string }>();
    if (outputIds.length) {
      const { data: outputs } = await db
        .from("reel_batch_outputs")
        .select("id, scheduled_for, publish_status")
        .in("id", outputIds);
      for (const o of outputs ?? []) outputById.set(o.id, o);
    }
    const titleById = new Map((jobs ?? []).map((j) => [j.id, j.title]));
    const downloadUrl = new Map<string, string>();
    await Promise.all(
      (clips ?? []).map(async (c) => {
        const { data: signed } = await bucket.createSignedUrl(c.object_path, SIGNED_URL_TTL, {
          download: cutClipFileName(titleById.get(c.job_id), c.sequence),
        });
        if (signed?.signedUrl) downloadUrl.set(c.object_path, signed.signedUrl);
      }),
    );
    return {
      jobs: (jobs ?? []).map((j) => {
        const stats = (j.stats ?? {}) as Record<string, unknown>;
        return {
          id: j.id,
          status: j.status as VideoCutStatus,
          sourceUrl: j.source_url,
          title: j.title,
          createdAt: j.created_at,
          failCode: j.status === "failed" ? String(stats["fail_code"] ?? "other") : null,
          batchId: j.batch_id ?? null,
          clips: (clips ?? [])
            .filter((c) => c.job_id === j.id)
            .map((c) => ({
              id: c.id,
              sequence: c.sequence,
              startSec: Number(c.start_sec),
              endSec: Number(c.end_sec),
              caption: c.caption,
              selected: c.selected,
              url: viewUrl.get(c.object_path) ?? null,
              downloadUrl: downloadUrl.get(c.object_path) ?? null,
              calendar: (() => {
                const o = c.output_id ? outputById.get(c.output_id) : undefined;
                return o && c.output_id
                  ? { outputId: c.output_id, scheduledFor: o.scheduled_for, publishStatus: o.publish_status }
                  : null;
              })(),
            })),
        };
      }),
    };
  });

export const saveVideoCutClip = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        clipId: z.string().uuid(),
        caption: z.string().max(CUT_CAPTION_MAX).optional(),
        selected: z.boolean().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const patch: { caption?: string; selected?: boolean; updated_at: string } = {
      updated_at: new Date().toISOString(),
    };
    if (data.caption !== undefined) {
      const caption = plainDashes(data.caption).trim();
      if (!caption) return { ok: false as const, error: "empty" as const };
      patch.caption = caption;
    }
    if (data.selected !== undefined) patch.selected = data.selected;
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: rows, error } = await db
      .from("video_cut_clips")
      .update(patch)
      .eq("id", data.clipId)
      .eq("user_id", context.userId)
      .select("id, caption, selected, output_id");
    if (error || !rows?.length) {
      if (error) console.error("video cut clip save failed", error.message);
      return { ok: false as const, error: "save" as const };
    }
    // Клип уже в «Календаре» и ещё не ушёл в соцсети - подпись там тоже меняем.
    const outputId = rows[0]!.output_id;
    if (patch.caption && outputId) {
      const { error: syncError } = await db
        .from("reel_batch_outputs")
        .update({ caption: patch.caption })
        .eq("id", outputId)
        .in("publish_status", ["none", "failed"]);
      if (syncError) console.error("video cut caption sync failed", syncError.message);
    }
    return { ok: true as const, caption: rows[0]!.caption, selected: rows[0]!.selected };
  });

export const deleteVideoCut = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ jobId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: job } = await db
      .from("video_cut_jobs")
      .select("id, status")
      .eq("id", data.jobId)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (!job) return { ok: false as const };
    if (job.status === "processing") return { ok: false as const };
    const { data: clips } = await db
      .from("video_cut_clips")
      .select("object_path, output_id")
      .eq("job_id", job.id);
    // Клипы в «Календаре» (0042) остаются там: их файлы не трогаем.
    const paths = (clips ?? []).filter((c) => !c.output_id).map((c) => c.object_path);
    if (paths.length) await db.storage.from(BUCKET).remove(paths);
    const { error } = await db
      .from("video_cut_jobs")
      .delete()
      .eq("id", job.id)
      .eq("user_id", context.userId);
    return { ok: !error };
  });
