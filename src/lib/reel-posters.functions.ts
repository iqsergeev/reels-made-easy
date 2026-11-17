import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { POSTER_BUCKET, POSTER_MAX_BYTES, parsePosterDataUrl, posterPath } from "./reel-poster";

/**
 * Сохраняет превью готового ролика (0026). Кадр снимает браузер при первом показе ролика;
 * сервер проверяет, что ролик этого пользователя и превью ещё нет, кладёт JPEG в приватный
 * бакет reel-posters и записывает путь. Повторный вызов для того же ролика ничего не меняет.
 */
export const saveReelPoster = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        outputId: z.string().uuid(),
        // base64 раздувает на ~4/3 - запас на заголовок data URL.
        dataUrl: z.string().min(100).max(Math.ceil((POSTER_MAX_BYTES * 4) / 3) + 64),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const userId = context.userId;
    const bytes = parsePosterDataUrl(data.dataUrl);
    const path = posterPath(userId, data.outputId);
    if (!bytes || !path) return { ok: false as const };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row, error } = await supabaseAdmin
      .from("reel_batch_outputs")
      .select("id, poster_path, reel_batches!inner(user_id, status)")
      .eq("id", data.outputId)
      .maybeSingle();
    if (error || !row) return { ok: false as const };
    const batch = (row as unknown as { reel_batches: { user_id: string; status: string } | null }).reel_batches;
    if (!batch || batch.user_id !== userId || batch.status !== "ready") return { ok: false as const };
    if (row.poster_path) return { ok: true as const, already: true };
    const up = await supabaseAdmin.storage
      .from(POSTER_BUCKET)
      .upload(path, bytes, { contentType: "image/jpeg", upsert: true, cacheControl: "31536000" });
    if (up.error) {
      console.error("poster upload failed", up.error);
      return { ok: false as const };
    }
    const { error: updateError } = await supabaseAdmin
      .from("reel_batch_outputs")
      .update({ poster_path: path })
      .eq("id", data.outputId)
      .is("poster_path", null);
    if (updateError) {
      console.error("poster save failed", updateError);
      return { ok: false as const };
    }
    return { ok: true as const };
  });
