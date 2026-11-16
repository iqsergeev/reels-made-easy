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
      // Since migration 0013 every asset may carry its own code word.
      const withKind = await db.from("reel_batch_assets").select("object_path,file_name,content_type,hook_text,code_word,backing_kind").eq("batch_id", batchId).order("created_at").order("id");
      if (!withKind.error) return withKind.data ?? [];
      const withWords = await db.from("reel_batch_assets").select("object_path,file_name,content_type,hook_text,code_word").eq("batch_id", batchId).order("created_at").order("id");
      if (!withWords.error) return withWords.data ?? [];
      const withHooks = await db.from("reel_batch_assets").select("object_path,file_name,content_type,hook_text").eq("batch_id", batchId).order("created_at").order("id");
      if (!withHooks.error) return withHooks.data ?? [];
      // Before migration 0008 the hook_text column does not exist yet.
      const { data, error } = await db.from("reel_batch_assets").select("object_path,file_name,content_type").eq("batch_id", batchId).order("created_at").order("id");
      if (error) throw new Error("Assets read failed");
      return data ?? [];
    },
    async download(path, seconds) {
      const { data, error } = await db.storage.from("reel-source-videos").createSignedUrl(path, seconds);
      if (error || !data) throw new Error("Source URL failed");
      return browserUrl(data.signedUrl);
    },
    async batch(id) {
      const withReach = await db.from("reel_batches").select("id,user_id,status,niche,lang,kind,template_id").eq("id", id).maybeSingle();
      if (!withReach.error) return withReach.data;
      const { data, error } = await db.from("reel_batches").select("id,user_id,status,niche,lang").eq("id", id).maybeSingle();
      if (error) throw new Error("Batch read failed");
      return data;
    },
    async upload(path) {
      const { data, error } = await db.storage.from("reel-ready-videos").createSignedUploadUrl(path, { upsert: true });
      if (error || !data) throw new Error("Upload URL failed");
      return browserUrl(data.signedUrl);
    },
    async complete(id, outputs) {
      const { data, error } = await db.rpc("complete_reel_batch", { p_batch_id: id, p_outputs: outputs });
      if (error) throw new Error("Complete failed");
      return data === true;
    },
    async fail(id) {
      const { data, error } = await db.from("reel_batches").update({ status: "failed" }).eq("id", id).eq("status", "processing").select("id");
      if (error) throw new Error("Fail update failed");
      return (data?.length ?? 0) === 1;
    },

    async reachTemplate(templateId) {
      const { data, error } = await db
        .from("reach_templates")
        .select("id,hook_type,cut_point_sec,cut_frame,duration_sec,fps,hook_duration_sec,tail_path,audio_path,status")
        .eq("id", templateId)
        .maybeSingle();
      if (error) throw new Error("Reach template read failed");
      if (!data || (data.status !== "ready" && data.status !== "needs_review")) return null;
      const { data: layers, error: layerError } = await db
        .from("reach_template_text_layers")
        .select("content,x,y,width,height,align,font_size,font_weight,font_color,stroke_color,stroke_width,box_color,box_alpha,start_sec,end_sec,z_index,region")
        .eq("template_id", templateId)
        .order("z_index")
        .order("created_at");
      if (layerError) throw new Error("Reach layers read failed");
      return {
        id: data.id,
        hook_type: data.hook_type ?? null,
        cut_point_sec: data.cut_point_sec ?? null,
        cut_frame: data.cut_frame ?? null,
        duration_sec: data.duration_sec ?? null,
        fps: data.fps ?? null,
        hook_duration_sec: data.hook_duration_sec ?? null,
        tail_path: data.tail_path ?? null,
        audio_path: data.audio_path ?? null,
        text_layers: layers ?? [],
      };
    },
    async downloadReach(path, seconds) {
      const { data, error } = await db.storage.from("reach-templates").createSignedUrl(path, seconds);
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
  };
}