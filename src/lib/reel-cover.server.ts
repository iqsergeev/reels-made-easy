import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissingColumn } from "./reel-batches.functions";
import {
  COVER_AI_ASPECT,
  COVER_AI_MODEL,
  COVER_BUCKET,
  COVER_MAX_BYTES,
  buildAiCoverPrompt,
  detectImageExt,
  mimeForCoverExt,
  nextCoverPath,
} from "./reel-cover";

const DEFAULT_SIGNED_TTL = 60 * 60 * 6;
const KIE_POLL_INTERVAL_MS = 1500;
const KIE_POLL_MAX_ATTEMPTS = 32;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function saveCoverBytes(params: {
  admin: SupabaseClient;
  userId: string;
  outputId: string;
  previousPath?: string | null;
  bytes: Uint8Array;
  ext: "jpg" | "png" | "webp";
  contentType: string;
  signedTtl?: number | undefined;
}): Promise<{ ok: true; coverPath: string; coverUrl: string } | { ok: false; error: "save" | "not_ready" }> {
  const path = nextCoverPath(params.userId, params.outputId, params.ext);
  if (!path) return { ok: false, error: "save" };

  // XR-META-019: обложка уходит в Instagram вместе с роликом, убираем служебные метаданные.
  const { stripImageMetadataBytes } = await import("./image-metadata-strip");
  const coverBytes = stripImageMetadataBytes(params.bytes, "cover:" + params.outputId);
  const up = await params.admin.storage
    .from(COVER_BUCKET)
    .upload(path, coverBytes, { contentType: params.contentType, upsert: true, cacheControl: "31536000" });
  if (up.error) {
    console.error("cover upload failed", up.error);
    return { ok: false, error: "save" };
  }

  const { error: updateError } = await params.admin
    .from("reel_batch_outputs")
    .update({ cover_path: path })
    .eq("id", params.outputId);
  if (updateError) {
    if (isMissingColumn(updateError)) return { ok: false, error: "not_ready" };
    console.error("cover db save failed", updateError);
    return { ok: false, error: "save" };
  }

  if (params.previousPath && params.previousPath !== path) {
    void params.admin.storage.from(COVER_BUCKET).remove([params.previousPath]).catch(() => {});
  }

  const ttl = Math.max(60, params.signedTtl ?? DEFAULT_SIGNED_TTL);
  const signed = await params.admin.storage.from(COVER_BUCKET).createSignedUrl(path, ttl);
  if (signed.error || !signed.data?.signedUrl) {
    console.error("cover sign failed", signed.error);
    return { ok: false, error: "save" };
  }
  return { ok: true, coverPath: path, coverUrl: signed.data.signedUrl };
}

/** Генерирует вертикальную 9:16 обложку через ИИ и сохраняет за постом в reel-covers. */
export async function generateAndSaveReelCover(params: {
  admin: SupabaseClient;
  userId: string;
  outputId: string;
  prompt: string;
  previousPath?: string | null;
  signedTtl?: number | undefined;
}): Promise<
  | { ok: true; coverPath: string; coverUrl: string }
  | { ok: false; error: "unavailable" | "busy" | "timeout" | "failed" | "save" | "not_ready" | "no_credits" }
> {
  const { buildKieTask, createKieTask, getKieTask, isKieConfigured } = await import("./kie-client.server");
  if (!isKieConfigured()) return { ok: false, error: "unavailable" };

  const built = buildKieTask({
    model: COVER_AI_MODEL,
    prompt: buildAiCoverPrompt(params.prompt),
    aspect: COVER_AI_ASPECT,
    params: { size: "1K" },
    refs: {},
  });
  if (!built.ok) return { ok: false, error: "unavailable" };

  // Обложка - картинка Nano Banana 2 1K: списываем цену этой картинки со всех аккаунтов, включая админов.
  const { contentModel, contentUnitCost } = await import("./content-models");
  const { debitCredits, refundCredits } = await import("./credits.server");
  const coverCost = contentUnitCost(contentModel(COVER_AI_MODEL), { size: "1K" });
  const coverDebit = await debitCredits(params.admin as never, params.userId, coverCost, "cover:" + COVER_AI_MODEL);
  if (!coverDebit.ok) return { ok: false, error: coverDebit.reason === "insufficient" ? "no_credits" : "save" };
  const refundCover = () => refundCredits(params.admin as never, params.userId, coverCost, "cover_refund:" + COVER_AI_MODEL).catch(() => undefined);

  const created = await createKieTask(built.body);
  if (!created.ok) {
    await refundCover();
    return {
      ok: false,
      error: created.error === "busy" ? "busy" : "failed",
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
      await refundCover();
      return { ok: false, error: "failed" };
    }
  }
  if (!imageUrl) {
    await refundCover();
    return { ok: false, error: "timeout" };
  }

  let bytes: Uint8Array;
  try {
    const res = await fetch(imageUrl, { signal: AbortSignal.timeout(25_000) });
    if (!res.ok) {
      await refundCover();
      return { ok: false, error: "failed" };
    }
    const ab = await res.arrayBuffer();
    bytes = new Uint8Array(ab);
  } catch {
    await refundCover();
    return { ok: false, error: "failed" };
  }

  if (bytes.length < 200 || bytes.length > COVER_MAX_BYTES) {
    await refundCover();
    return { ok: false, error: "failed" };
  }
  const ext = detectImageExt(bytes) ?? "jpg";
  const saved = await saveCoverBytes({
    admin: params.admin,
    userId: params.userId,
    outputId: params.outputId,
    previousPath: params.previousPath ?? null,
    bytes,
    ext,
    contentType: mimeForCoverExt(ext),
    signedTtl: params.signedTtl,
  });
  if (!saved.ok) await refundCover();
  return saved;
}
