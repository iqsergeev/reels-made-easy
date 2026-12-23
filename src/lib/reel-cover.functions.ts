import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isMissingColumn } from "./reel-batches.functions";
import {
  COVER_BUCKET,
  COVER_MAX_BYTES,
  COVER_PROMPT_MAX,
  parseCoverDataUrl,
} from "./reel-cover";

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

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { saveCoverBytes } = await import("./reel-cover.server");
    const res = await saveCoverBytes({
      admin: supabaseAdmin as never,
      userId: context.userId,
      outputId: data.outputId,
      previousPath: owned.row.cover_path ?? null,
      bytes: parsed.bytes,
      ext: parsed.ext,
      contentType: parsed.contentType,
    });
    if (!res.ok) return res;
    return { ok: true as const, coverUrl: res.coverUrl };
  });

/** Генерирует вертикальную 9:16 обложку через ИИ и сохраняет за постом. */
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

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { generateAndSaveReelCover } = await import("./reel-cover.server");
    const res = await generateAndSaveReelCover({
      admin: supabaseAdmin as never,
      userId: context.userId,
      outputId: data.outputId,
      prompt: data.prompt,
      previousPath: owned.row.cover_path ?? null,
    });
    if (!res.ok) return res;
    return { ok: true as const, coverUrl: res.coverUrl };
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
