/**
 * «Нарезка видео» → «Календарь» (0042): человек сам ставит клипы в календарь или публикует сразу.
 * Клип становится строкой reel_batch_outputs в служебной партии kind=cuts, поэтому дальше
 * работает обычный конвейер: календарь, publishOutputs, доплата за аккаунт, режим Reels, музыка.
 * Автопилот такие клипы сам не ставит: строка всегда создаётся уже со временем.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { parsePostingSlots } from "./calendar-slots";
import { plainDashes } from "./video-cuts";
import { canUseVideoCuts } from "./video-cuts.functions";
import {
  CUTS_BATCH_KIND,
  CUTS_PLACE_MAX,
  pickFreeSlots,
  type CutPlaceError,
} from "./video-cuts-calendar";

export type CutPlacement = { clipId: string; outputId: string; scheduledFor: string };

export type PlaceVideoCutClipsResult =
  { ok: true; batchId: string; placements: CutPlacement[] } | { ok: false; error: CutPlaceError };

export const placeVideoCutClips = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        jobId: z.string().uuid(),
        clipIds: z.array(z.string().uuid()).min(1).max(CUTS_PLACE_MAX),
        mode: z.enum(["nearest", "at", "now"]),
        /** Для mode=at: выбранный слот (UTC ISO). */
        at: z.string().datetime().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<PlaceVideoCutClipsResult> => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    if (!(await canUseVideoCuts(db, context.userId)))
      return { ok: false, error: "subscription_required" };

    const { data: job, error: jobError } = await db
      .from("video_cut_jobs")
      .select("id, status, batch_id")
      .eq("id", data.jobId)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (jobError) console.error("cut place job failed", jobError.message);
    if (!job) return { ok: false, error: "not_found" };
    if (job.status !== "ready") return { ok: false, error: "not_ready" };

    const { data: clipRows, error: clipError } = await db
      .from("video_cut_clips")
      .select("id, sequence, object_path, caption, output_id")
      .eq("job_id", job.id)
      .eq("user_id", context.userId)
      .in("id", data.clipIds)
      .order("sequence");
    if (clipError) console.error("cut place clips failed", clipError.message);
    const clips = clipRows ?? [];
    if (!clips.length) return { ok: false, error: "not_found" };

    // Служебная партия задачи: одна на нарезку, создаём при первом нажатии.
    let batchId = job.batch_id;
    if (!batchId) {
      const { data: batch, error: batchError } = await db
        .from("reel_batches")
        .insert({
          user_id: context.userId,
          status: "ready",
          source_count: 1,
          kind: CUTS_BATCH_KIND,
          lang: "ru",
        })
        .select("id")
        .single();
      if (batchError || !batch) {
        console.error("cut place batch failed", batchError?.message);
        return { ok: false, error: "save" };
      }
      const { data: linked } = await db
        .from("video_cut_jobs")
        .update({ batch_id: batch.id })
        .eq("id", job.id)
        .is("batch_id", null)
        .select("batch_id");
      if (linked?.length) {
        batchId = batch.id;
      } else {
        // Параллельное нажатие успело раньше - берём его партию, свою убираем.
        await db.from("reel_batches").delete().eq("id", batch.id).eq("user_id", context.userId);
        const { data: again } = await db
          .from("video_cut_jobs")
          .select("batch_id")
          .eq("id", job.id)
          .maybeSingle();
        batchId = again?.batch_id ?? null;
      }
      if (!batchId) return { ok: false, error: "save" };
    }

    // Уже стоящие в календаре клипы не дублируем: возвращаем их место как есть.
    const existingIds = clips.map((c) => c.output_id).filter((id): id is string => Boolean(id));
    const existing = new Map<string, string>();
    if (existingIds.length) {
      const { data: rows } = await db
        .from("reel_batch_outputs")
        .select("id, scheduled_for")
        .in("id", existingIds);
      for (const row of rows ?? []) if (row.scheduled_for) existing.set(row.id, row.scheduled_for);
    }
    const placements: CutPlacement[] = [];
    const todo = clips.filter((c) => {
      const when = c.output_id ? existing.get(c.output_id) : undefined;
      if (c.output_id && when)
        placements.push({ clipId: c.id, outputId: c.output_id, scheduledFor: when });
      return !(c.output_id && when);
    });
    if (!todo.length) return { ok: true, batchId, placements };

    let times: string[];
    if (data.mode === "now") {
      const now = new Date().toISOString();
      times = todo.map(() => now);
    } else {
      const now = new Date();
      let start = now;
      if (data.mode === "at") {
        const at = data.at ? new Date(data.at) : null;
        if (!at || !Number.isFinite(at.getTime()) || at.getTime() <= now.getTime())
          return { ok: false, error: "past" };
        start = at;
      }
      const { data: profile } = await db
        .from("profiles")
        .select("posting_slots")
        .eq("user_id", context.userId)
        .maybeSingle();
      const slots = parsePostingSlots(profile?.posting_slots);
      // Занятые слоты - все ролики пользователя в календаре, включая другие нарезки.
      const { data: batches } = await db
        .from("reel_batches")
        .select("id")
        .eq("user_id", context.userId)
        .eq("status", "ready");
      const batchIds = (batches ?? []).map((b) => b.id);
      let occupied: (string | null)[] = [];
      if (batchIds.length) {
        const { data: rows, error } = await db
          .from("reel_batch_outputs")
          .select("scheduled_for")
          .in("batch_id", batchIds)
          .not("scheduled_for", "is", null);
        if (error) {
          console.error("cut place calendar failed", error.message);
          return { ok: false, error: "save" };
        }
        occupied = (rows ?? []).map((r) => r.scheduled_for);
      }
      times = pickFreeSlots({ occupied, start, count: todo.length, slots, now });
      if (times.length < todo.length) return { ok: false, error: "calendar_full" };
    }

    const { data: inserted, error: insertError } = await db
      .from("reel_batch_outputs")
      .insert(
        todo.map((c, i) => ({
          batch_id: batchId!,
          object_path: c.object_path,
          hook_text: "",
          sequence: c.sequence,
          caption: plainDashes(c.caption).trim().slice(0, 2200) || null,
          scheduled_for: times[i]!,
          publish_status: "none",
        })),
      )
      .select("id, object_path, scheduled_for");
    if (insertError || !inserted?.length) {
      console.error("cut place insert failed", insertError?.message);
      return { ok: false, error: "save" };
    }
    const byPath = new Map(inserted.map((row) => [row.object_path, row]));
    for (const c of todo) {
      const row = byPath.get(c.object_path);
      if (!row?.scheduled_for) continue;
      const { error } = await db
        .from("video_cut_clips")
        .update({ output_id: row.id })
        .eq("id", c.id)
        .eq("user_id", context.userId);
      if (error) console.error("cut place link failed", error.message);
      placements.push({ clipId: c.id, outputId: row.id, scheduledFor: row.scheduled_for });
    }
    return { ok: true, batchId, placements };
  });
