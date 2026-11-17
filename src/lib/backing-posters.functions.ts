import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isOwnBackingPath } from "./reach-section";
import { POSTER_BUCKET, POSTER_MAX_BYTES, backingPosterPath, parsePosterDataUrl } from "./reel-poster";

/**
 * Сохраняет превью подложки (0030). Кадр снимает браузер: при загрузке - из исходного файла,
 * для старых подложек - при первом показе. Сервер проверяет, что подложка в «Твоих подложках»
 * этого пользователя (RLS) и превью ещё нет, кладёт JPEG в приватный бакет reel-posters
 * и записывает путь. Повторный вызов ничего не меняет.
 */
export const saveBackingPoster = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        path: z.string().min(1).max(700),
        dataUrl: z.string().min(100).max(Math.ceil((POSTER_MAX_BYTES * 4) / 3) + 64),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const userId = context.userId;
    if (!isOwnBackingPath(userId, data.path)) return { ok: false as const };
    const bytes = parsePosterDataUrl(data.dataUrl);
    if (!bytes) return { ok: false as const };
    // Своя строка - под RLS клиента: чужую подложку так не найти.
    const { data: row, error } = await context.supabase
      .from("user_backings")
      .select("id, poster_path")
      .eq("user_id", userId)
      .eq("object_path", data.path)
      .maybeSingle();
    if (error || !row) return { ok: false as const };
    if (row.poster_path) return { ok: true as const, already: true };
    const path = backingPosterPath(userId, row.id);
    if (!path) return { ok: false as const };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const up = await supabaseAdmin.storage
      .from(POSTER_BUCKET)
      .upload(path, bytes, { contentType: "image/jpeg", upsert: true, cacheControl: "31536000" });
    if (up.error) {
      console.error("backing poster upload failed", up.error.message);
      return { ok: false as const };
    }
    const { error: updateError } = await supabaseAdmin
      .from("user_backings")
      .update({ poster_path: path })
      .eq("id", row.id)
      .eq("user_id", userId)
      .is("poster_path", null);
    if (updateError) {
      console.error("backing poster save failed", updateError.message);
      return { ok: false as const };
    }
    return { ok: true as const };
  });
