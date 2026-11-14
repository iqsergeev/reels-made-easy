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