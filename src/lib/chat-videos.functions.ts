import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const READY_BUCKET = "reel-ready-videos";
const POSTER_BUCKET = "reel-posters";
/** Ссылки живут час: чат перечитывает их при каждом опросе. */
const SIGNED_URL_TTL = 3600;
/** Сколько роликов из чата держим на экране за раз. */
export const CHAT_VIDEOS_MAX = 20;

export type ChatVideo = {
  id: string;
  batchId: string;
  hook: string;
  caption: string;
  url: string;
  downloadUrl: string;
  posterUrl?: string;
  publishStatus: string;
  scheduledFor: string | null;
};

export type ChatVideoBatch = {
  id: string;
  /** queued / processing / ready / failed; missing - партии нет (удалена или чужая). */
  status: string;
  videos: ChatVideo[];
};

/**
 * Ролики, собранные из чата: статус каждой партии и готовые видео со ссылками.
 * Читаем только свои партии (RLS + фильтр по user_id), ссылки подписывает сервер.
 */
export const getChatVideos = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ batchIds: z.array(z.string().uuid()).min(1).max(CHAT_VIDEOS_MAX) }).parse(d),
  )
  .handler(async ({ data, context }): Promise<{ ok: true; batches: ChatVideoBatch[] } | { ok: false; error: string }> => {
    const db = context.supabase;
    const { data: batchRows, error: batchError } = await db
      .from("reel_batches")
      .select("id, status")
      .eq("user_id", context.userId)
      .in("id", data.batchIds);
    if (batchError) {
      console.error("chat videos batches failed", batchError);
      return { ok: false, error: "Не удалось проверить ролики. Попробуй ещё раз." };
    }
    const rows = batchRows ?? [];
    const readyIds = rows.filter((b) => b.status === "ready").map((b) => b.id);
    let outputs: {
      id: string;
      batch_id: string;
      sequence: number;
      hook_text: string | null;
      caption?: string | null;
      object_path: string;
      publish_status: string;
      scheduled_for: string | null;
      poster_path?: string | null;
    }[] = [];
    if (readyIds.length) {
      const { data: outRows, error: outError } = await db
        .from("reel_batch_outputs")
        .select("id, batch_id, sequence, hook_text, caption, object_path, publish_status, scheduled_for, poster_path")
        .in("batch_id", readyIds)
        .order("sequence");
      if (outError) {
        console.error("chat videos outputs failed", outError);
        return { ok: false, error: "Не удалось загрузить ролики. Попробуй ещё раз." };
      }
      outputs = (outRows ?? []) as typeof outputs;
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const bucket = supabaseAdmin.storage.from(READY_BUCKET);
    const paths = [...new Set(outputs.map((o) => o.object_path))];
    const view = paths.length ? await bucket.createSignedUrls(paths, SIGNED_URL_TTL) : { data: [], error: null };
    const download = paths.length
      ? await bucket.createSignedUrls(paths, SIGNED_URL_TTL, { download: true })
      : { data: [], error: null };
    if (view.error || download.error) console.error("chat videos sign failed", view.error ?? download.error);
    const viewUrl = new Map((view.data ?? []).map((s) => [s.path, s.signedUrl]));
    const downloadUrl = new Map((download.data ?? []).map((s) => [s.path, s.signedUrl]));
    const posterPaths = outputs.filter((o) => o.poster_path).map((o) => [o.id, o.poster_path!] as const);
    const posterUrl = new Map<string, string>();
    if (posterPaths.length) {
      const signed = await supabaseAdmin.storage
        .from(POSTER_BUCKET)
        .createSignedUrls(posterPaths.map(([, p]) => p), SIGNED_URL_TTL);
      const byPath = new Map((signed.data ?? []).filter((s) => s.signedUrl).map((s) => [s.path, s.signedUrl]));
      for (const [id, p] of posterPaths) {
        const url = byPath.get(p);
        if (url) posterUrl.set(id, url);
      }
    }
    const byBatch = new Map<string, ChatVideo[]>();
    for (const o of outputs) {
      const url = viewUrl.get(o.object_path);
      if (!url) continue;
      const list = byBatch.get(o.batch_id) ?? [];
      const poster = posterUrl.get(o.id);
      list.push({
        id: o.id,
        batchId: o.batch_id,
        hook: o.hook_text ?? "",
        caption: o.caption ?? "",
        url,
        downloadUrl: downloadUrl.get(o.object_path) ?? url,
        ...(poster ? { posterUrl: poster } : {}),
        publishStatus: o.publish_status,
        scheduledFor: o.scheduled_for,
      });
      byBatch.set(o.batch_id, list);
    }
    const known = new Map(rows.map((b) => [b.id, b.status]));
    return {
      ok: true,
      batches: data.batchIds.map((id) => ({
        id,
        status: known.get(id) ?? "missing",
        videos: byBatch.get(id) ?? [],
      })),
    };
  });
