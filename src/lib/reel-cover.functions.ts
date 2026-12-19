import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isMissingColumn } from "./reel-batches.functions";
import {
  COVER_AI_ASPECT,
  COVER_AI_MODEL,
  COVER_BUCKET,
  COVER_MAX_BYTES,
  COVER_PROMPT_MAX,
  buildAiCoverPrompt,
  detectImageExt,
  mimeForCoverExt,
  nextCoverPath,
  parseCoverDataUrl,
} from "./reel-cover";

const SIGNED_TTL = 60 * 60 * 6;
const KIE_POLL_INTERVAL_MS = 1500;
const KIE_POLL_MAX_ATTEMPTS = 32;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type OwnedRow = {
  id: string;
  cover_path?: string | null;
  reel_batches: { user_id: string } | null;
};

async function loadOwnedOutput(
  outputId: string,
  userId: string,
): Promise<{ ok: true; row: OwnedRow; hasCoverColumn: boolean } | { ok: false; error: "not_found" | "not_ready" }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const first = await supabaseAdmin
    .from("reel_batch_outputs")
    .select("id, cover_path, reel_batches!inner(user_id)")
    .eq("id", outputId)
    .maybeSingle();

  if (first.error && isMissingColumn(first.error)) {
    return { ok: false, error: "not_ready" };
  }
  if (first.error || !first.data) {
    return { ok: false, error: "not_found" };
  }
  const row = first.data as unknown as OwnedRow;
  if (!row.reel_batches || row.reel_batches.user_id !== userId) {
    return { ok: false, error: "not_found" };
  }
  return { ok: true, row, hasCoverColumn: true };
}

async function saveCoverBytes(params: {
  userId: string;
  outputId: string;
  previousPath?: string | null;
  bytes: Uint8Array;
  ext: "jpg" | "png" | "webp";
  contentType: string;
}): Promise<{ ok: true; coverUrl: string } | { ok: false; error: "save" | "not_ready" }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const path = nextCoverPath(params.userId, params.outputId, params.ext);
  if (!path) return { ok: false, error: "save" };

  const up = await supabaseAdmin.storage
    .from(COVER_BUCKET)
    .upload(path, params.bytes, { contentType: params.contentType, upsert: true, cacheControl: "31536000" });
  if (up.error) {
    console.error("cover upload failed", up.error);
    return { ok: false, error: "save" };
  }

  const { error: updateError } = await supabaseAdmin
    .from("reel_batch_outputs")
    .update({ cover_path: path })
    .eq("id", params.outputId);
  if (updateError) {
    if (isMissingColumn(updateError)) return { ok: false, error: "not_ready" };
    console.error("cover db save failed", updateError);
    return { ok: false, error: "save" };
  }

  if (params.previousPath && params.previousPath !== path) {
    void supabaseAdmin.storage.from(COVER_BUCKET).remove([params.previousPath]).catch(() => {});
  }

  const signed = await supabaseAdmin.storage.from(COVER_BUCKET).createSignedUrl(path, SIGNED_TTL);
  if (signed.error || !signed.data?.signedUrl) {
    console.error("cover sign failed", signed.error);
    return { ok: false, error: "save" };
  }
  return { ok: true, coverUrl: signed.data.signedUrl };
}

/** Загружает пользовательскую обложку (JPG/PNG/WebP) и сохраняет её за постом в Медиаплане. */
export const uploadReelCover = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        outputId: z.string().uuid(),
        dataUrl: z.string().min(64).max(Math.ceil((COVER_MAX_BYTES * 4) / 3) + 128),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const parsed = parseCoverDataUrl(data.dataUrl);
    if (!parsed) return { ok: false as const, error: "invalid_file" as const };

    const owned = await loadOwnedOutput(data.outputId, context.userId);
    if (!owned.ok) return { ok: false as const, error: owned.error };

    return saveCoverBytes({
      userId: context.userId,
      outputId: data.outputId,
      previousPath: owned.row.cover_path ?? null,
      bytes: parsed.bytes,
      ext: parsed.ext,
      contentType: parsed.contentType,
    });
  });

/** Генерирует вертикальную 9:16 обложку через ИИ (Nano Banana под капотом) и сохраняет за постом. */
export const generateReelCover = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        outputId: z.string().uuid(),
        prompt: z.string().trim().min(3).max(COVER_PROMPT_MAX),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const owned = await loadOwnedOutput(data.outputId, context.userId);
    if (!owned.ok) return { ok: false as const, error: owned.error };

    const { buildKieTask, createKieTask, getKieTask, isKieConfigured } = await import("./kie-client.server");
    if (!isKieConfigured()) return { ok: false as const, error: "unavailable" as const };

    const built = buildKieTask({
      model: COVER_AI_MODEL,
      prompt: buildAiCoverPrompt(data.prompt),
      aspect: COVER_AI_ASPECT,
      params: { size: "1K" },
      refs: {},
    });
    if (!built.ok) return { ok: false as const, error: "unavailable" as const };

    const created = await createKieTask(built.body);
    if (!created.ok) {
      return {
        ok: false as const,
        error: created.error === "busy" ? ("busy" as const) : ("failed" as const),
      };
    }

    let imageUrl: string | null = null;
    for (let attempt = 0; attempt < KIE_POLL_MAX_ATTEMPTS; attempt++) {
      await sleep(KIE_POLL_INTERVAL_MS);
      const state = await getKieTask(created.taskId);
      if (state.state === "success" && state.urls[0]) {
        imageUrl = state.urls[0];
        break;
      }
      if (state.state === "fail") {
        return { ok: false as const, error: "failed" as const };
      }
    }
    if (!imageUrl) return { ok: false as const, error: "timeout" as const };

    let bytes: Uint8Array;
    try {
      const res = await fetch(imageUrl, { signal: AbortSignal.timeout(25_000) });
      if (!res.ok) return { ok: false as const, error: "failed" as const };
      const ab = await res.arrayBuffer();
      bytes = new Uint8Array(ab);
    } catch {
      return { ok: false as const, error: "failed" as const };
    }

    if (bytes.length < 200 || bytes.length > COVER_MAX_BYTES) {
      return { ok: false as const, error: "failed" as const };
    }
    const ext = detectImageExt(bytes) ?? "jpg";
    return saveCoverBytes({
      userId: context.userId,
      outputId: data.outputId,
      previousPath: owned.row.cover_path ?? null,
      bytes,
      ext,
      contentType: mimeForCoverExt(ext),
    });
  });

/** Убирает пользовательскую обложку поста (возвращает обычное превью ролика). */
export const removeReelCover = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ outputId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const owned = await loadOwnedOutput(data.outputId, context.userId);
    if (!owned.ok) return { ok: false as const, error: owned.error };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("reel_batch_outputs")
      .update({ cover_path: null })
      .eq("id", data.outputId);
    if (error) {
      if (isMissingColumn(error)) return { ok: false as const, error: "not_ready" as const };
      console.error("cover remove failed", error);
      return { ok: false as const, error: "save" as const };
    }

    if (owned.row.cover_path) {
      void supabaseAdmin.storage.from(COVER_BUCKET).remove([owned.row.cover_path]).catch(() => {});
    }
    return { ok: true as const };
  });
