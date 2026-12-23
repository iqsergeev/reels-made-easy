import type { WorkerStore } from "@/lib/render-worker.server";
import { hasActiveSubscription } from "@/lib/subscription";

export async function createWorkerStore(): Promise<WorkerStore> {
  // This module is loaded only after the worker credential has been verified.
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const browserBase = import.meta.env["VITE_SUPABASE_URL"];
  function browserUrl(value: string): string {
    const url = new URL(value);
    const base = new URL(browserBase);
    url.protocol = base.protocol;
    url.host = base.host;
    return url.toString();
  }
  return {
    async claim() {
      const { data, error } = await db.rpc("claim_reel_batch");
      if (error) throw new Error("Claim failed");
      return data?.[0] ?? null;
    },
    async assets(batchId) {
      // 0083/0091: вид и позиция текста из превью едут воркеру вместе с исходником.
      const withStyle = await db
        .from("reel_batch_assets")
        .select("object_path,file_name,content_type,hook_text,code_word,backing_kind,text_style")
        .eq("batch_id", batchId)
        .order("created_at")
        .order("id");
      if (!withStyle.error) return withStyle.data ?? [];
      // Since migration 0013 every asset may carry its own code word.
      const withKind = await db
        .from("reel_batch_assets")
        .select("object_path,file_name,content_type,hook_text,code_word,backing_kind")
        .eq("batch_id", batchId)
        .order("created_at")
        .order("id");
      if (!withKind.error) return withKind.data ?? [];
      const withWords = await db
        .from("reel_batch_assets")
        .select("object_path,file_name,content_type,hook_text,code_word")
        .eq("batch_id", batchId)
        .order("created_at")
        .order("id");
      if (!withWords.error) return withWords.data ?? [];
      const withHooks = await db
        .from("reel_batch_assets")
        .select("object_path,file_name,content_type,hook_text")
        .eq("batch_id", batchId)
        .order("created_at")
        .order("id");
      if (!withHooks.error) return withHooks.data ?? [];
      // Before migration 0008 the hook_text column does not exist yet.
      const { data, error } = await db
        .from("reel_batch_assets")
        .select("object_path,file_name,content_type")
        .eq("batch_id", batchId)
        .order("created_at")
        .order("id");
      if (error) throw new Error("Assets read failed");
      return data ?? [];
    },
    async download(path, seconds) {
      const { data, error } = await db.storage
        .from("reel-source-videos")
        .createSignedUrl(path, seconds);
      if (error || !data) throw new Error("Source URL failed");
      return browserUrl(data.signedUrl);
    },
    async batch(id) {
      // reel_style - миграция 0036 («Сценарные ролики»); до неё читаем как раньше.
      const withStyle = await db
        .from("reel_batches")
        .select("id,user_id,status,niche,lang,kind,template_id,reel_style")
        .eq("id", id)
        .maybeSingle();
      if (!withStyle.error) return withStyle.data;
      const withReach = await db
        .from("reel_batches")
        .select("id,user_id,status,niche,lang,kind,template_id")
        .eq("id", id)
        .maybeSingle();
      if (!withReach.error) return withReach.data;
      const { data, error } = await db
        .from("reel_batches")
        .select("id,user_id,status,niche,lang")
        .eq("id", id)
        .maybeSingle();
      if (error) throw new Error("Batch read failed");
      return data;
    },
    async scenarioMusic(batchId) {
      const { pickCurrentTrack, SCENARIO_MUSIC_BUCKET } =
        await import("@/lib/scenario-samples.server");
      const track = await pickCurrentTrack(db as never);
      if (!track) return null;
      const { data, error } = await db.storage
        .from(SCENARIO_MUSIC_BUCKET)
        .createSignedUrl(track.object_path, 3600);
      if (error || !data) return null;
      await db
        .from("reel_batches")
        .update({ music_track_id: track.id } as never)
        .eq("id", batchId);
      return { id: track.id, download_url: browserUrl(data.signedUrl), title: track.title };
    },
    async upload(path) {
      const { data, error } = await db.storage
        .from("reel-ready-videos")
        .createSignedUploadUrl(path, { upsert: true });
      if (error || !data) throw new Error("Upload URL failed");
      return browserUrl(data.signedUrl);
    },
    async complete(id, outputs) {
      const { data, error } = await db.rpc("complete_reel_batch", {
        p_batch_id: id,
        p_outputs: outputs,
      });
      if (error) throw new Error("Complete failed");
      return data === true;
    },
    async applyScenarioCaptions(id) {
      // Подписи сценарных роликов (0036): ролик N - подложка N по тому же порядку, что в /claim.
      const { data: assets, error } = await db
        .from("reel_batch_assets")
        .select("scenario_caption")
        .eq("batch_id", id)
        .order("created_at")
        .order("id");
      if (error) throw new Error("Scenario captions read failed");
      let written = 0;
      for (const [index, asset] of (assets ?? []).entries()) {
        const caption =
          typeof asset.scenario_caption === "string" ? asset.scenario_caption.trim() : "";
        if (!caption) continue;
        const { error: updateError } = await db
          .from("reel_batch_outputs")
          .update({ caption })
          .eq("batch_id", id)
          .eq("sequence", index + 1)
          .is("caption", null);
        if (updateError) throw new Error("Scenario caption update failed");
        written += 1;
      }
      return written;
    },
    async approveAutopilotBatch(id) {
      const { data: backing, error: checkErr } = await db
        .from("user_backings")
        .select("id")
        .eq("autopilot_batch_id", id)
        .limit(1);
      if (checkErr || !backing?.length) return 0;
      const { data: updated, error: updateErr } = await db
        .from("reel_batch_outputs")
        .update({ approved_at: new Date().toISOString() } as never)
        .eq("batch_id", id)
        .is("approved_at", null)
        .select("id");
      if (updateErr) throw new Error("Autopilot approve failed");
      return updated?.length ?? 0;
    },
    async markSkipped(id, count) {
      // До миграции 0022 колонки нет: ошибка, обработчик только логирует.
      const { error } = await db
        .from("reel_batches")
        .update({ skipped_sources: count })
        .eq("id", id);
      if (error) throw new Error("Skipped update failed");
    },
    async markBrokenSources(userId, paths) {
      const unique = [...new Set(paths.filter(Boolean))];
      if (!unique.length) return;
      const { error } = await db
        .from("user_backings")
        .update({
          autopilot_broken: true,
          autopilot_status: "skipped",
          autopilot_error: "broken",
        } as never)
        .eq("user_id", userId)
        .in("object_path", unique);
      if (error) throw new Error("Broken source update failed");
    },
    async fail(id) {
      const { data, error } = await db
        .from("reel_batches")
        .update({ status: "failed" })
        .eq("id", id)
        .eq("status", "processing")
        .select("id");
      if (error) throw new Error("Fail update failed");
      return (data?.length ?? 0) === 1;
    },

    async reachTemplate(templateId) {
      const baseColumns =
        "id,hook_type,cut_point_sec,cut_frame,duration_sec,fps,hook_duration_sec,tail_path,audio_path,status";
      const read = (columns: string) =>
        db.from("reach_templates").select(columns).eq("id", templateId).maybeSingle();
      let { data: row, error } = await read(
        `${baseColumns},insert_position,insert_start_sec,insert_end_sec,head_path`,
      );
      // До миграции 0019 колонок куска нет — читаем как раньше, кусок = начало.
      if (
        error &&
        (error.code === "42703" ||
          error.code === "PGRST204" ||
          /column .* does not exist|could not find the .* column/i.test(error.message ?? ""))
      ) {
        ({ data: row, error } = await read(baseColumns));
      }
      if (error) throw new Error("Reach template read failed");
      type ReachRow = {
        id: string;
        status: string | null;
        hook_type: unknown;
        cut_point_sec: unknown;
        cut_frame: unknown;
        duration_sec: unknown;
        fps: unknown;
        hook_duration_sec: unknown;
        tail_path: unknown;
        audio_path: unknown;
        insert_position?: unknown;
        insert_start_sec?: unknown;
        insert_end_sec?: unknown;
        head_path?: unknown;
      };
      const data = row as unknown as ReachRow | null;
      if (!data || (data.status !== "ready" && data.status !== "needs_review")) return null;
      const { data: layers, error: layerError } = await db
        .from("reach_template_text_layers")
        .select(
          "content,x,y,width,height,align,font_size,font_weight,font_color,stroke_color,stroke_width,box_color,box_alpha,start_sec,end_sec,z_index,region",
        )
        .eq("template_id", templateId)
        .order("z_index")
        .order("created_at");
      if (layerError) throw new Error("Reach layers read failed");
      const num = (value: unknown) => (value == null ? null : Number(value));
      const text = (value: unknown) => (typeof value === "string" ? value : null);
      return {
        id: String(data.id),
        hook_type: text(data.hook_type),
        cut_point_sec: num(data.cut_point_sec),
        cut_frame: num(data.cut_frame),
        duration_sec: num(data.duration_sec),
        fps: num(data.fps),
        hook_duration_sec: num(data.hook_duration_sec),
        tail_path: text(data.tail_path),
        audio_path: text(data.audio_path),
        insert_position: text(data.insert_position),
        insert_start_sec: num(data.insert_start_sec),
        insert_end_sec: num(data.insert_end_sec),
        head_path: text(data.head_path),
        text_layers: layers ?? [],
      };
    },
    async downloadReach(path, seconds) {
      const { data, error } = await db.storage
        .from("reach-templates")
        .createSignedUrl(path, seconds);
      if (error || !data) throw new Error("Reach media URL failed");
      return browserUrl(data.signedUrl);
    },
    async hasActivePlan(userId) {
      const { data, error } = await db
        .from("profiles")
        .select("subscription_status, subscription_expires_at")
        .eq("user_id", userId)
        .maybeSingle();
      // On a profile read error treat the batch as demo: better a watermark than a failed render.
      if (error) return false;
      return hasActiveSubscription(data);
    },
    async earlierBatches(userId, batchId) {
      const { data: self, error: selfError } = await db
        .from("reel_batches")
        .select("created_at")
        .eq("id", batchId)
        .maybeSingle();
      if (selfError || !self) throw new Error("Batch read failed");
      const { count, error } = await db
        .from("reel_batches")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .neq("id", batchId)
        .neq("status", "failed")
        .lte("created_at", self.created_at);
      // Ошибка чтения - считаем, что сборки были: лучше знак, чем бесплатный чистый ролик.
      if (error) throw new Error("Batches count failed");
      return count ?? 0;
    },
  };
}
