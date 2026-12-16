/**
 * «Подложка» (этап 1): серверные функции общего проекта чата и «Цеха».
 * Видео из чата переносим в хранилище подложек и создаём обычную заготовку workshop_drafts -
 * ту же запись, что видит «Цех». Генерации здесь нет: тексты приходят готовыми (заглушка или правка человека).
 */
import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { CHAT_ATTACH_BUCKET } from "./chat-attachments";
import { REACH_SOURCE_BUCKET } from "./reach-section";
import { chatBackingPath } from "./podlozhka-project";
import { cleanDraftPatch, draftFromRow, WORKSHOP_DRAFTS_MAX, type WorkshopDraft, type WorkshopDraftRow } from "./workshop-drafts";

import { SCENARIO_CAPTION_MAX } from "./scenario-reels";

const COLUMNS =
  "id, object_path, file_name, file_size, content_type, hook_text, caption, code_word, code_word_reward, status, batch_id, last_error, built_at, created_at, updated_at, autofill_done, reel_style";

async function admin(): Promise<SupabaseClient> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as SupabaseClient;
}

export type PodlozhkaResult = { ok: true; draft: WorkshopDraft } | { ok: false; error: string };

const startSchema = z.object({
  chatPath: z.string().min(3).max(400),
  name: z.string().min(1).max(200),
  contentType: z.string().max(100).default("video/mp4"),
  hookText: z.string().max(600),
  style: z.enum(["simple", "scenario"]),
});

/** Чат: видео из «+» становится подложкой и заготовкой «Цеха» (один проект на оба входа). */
export const startPodlozhkaFromChat = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => startSchema.parse(d))
  .handler(async ({ data, context }): Promise<PodlozhkaResult> => {
    const userId = context.userId;
    if (!data.chatPath.startsWith(`${userId}/`) || data.chatPath.includes(".."))
      return { ok: false, error: "Не удалось подтвердить владельца видео." };
    const db = await admin();
    const { count } = await db
      .from("workshop_drafts")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .neq("status", "built");
    if ((count ?? 0) >= WORKSHOP_DRAFTS_MAX)
      return { ok: false, error: `В производстве можно держать до ${WORKSHOP_DRAFTS_MAX} заготовок. Собери или удали лишние.` };
    const file = await db.storage.from(CHAT_ATTACH_BUCKET).download(data.chatPath);
    if (file.error || !file.data) return { ok: false, error: "Не получилось взять видео. Загрузи его ещё раз." };
    const path = chatBackingPath(userId, data.name, Date.now(), Math.random().toString(36).slice(2, 8));
    const up = await db.storage
      .from(REACH_SOURCE_BUCKET)
      .upload(path, file.data, { contentType: data.contentType, upsert: false });
    if (up.error) return { ok: false, error: "Не получилось сохранить подложку. Попробуй ещё раз." };
    const { data: row, error } = await db
      .from("workshop_drafts")
      .insert({
        user_id: userId,
        object_path: path,
        file_name: data.name,
        file_size: file.data.size,
        content_type: data.contentType,
        reel_style: data.style,
        ...cleanDraftPatch({ hookText: data.hookText }, data.style),
      })
      .select(COLUMNS)
      .single();
    if (error || !row) {
      await db.storage.from(REACH_SOURCE_BUCKET).remove([path]);
      return { ok: false, error: "Не удалось создать проект. Попробуй ещё раз." };
    }
    return { ok: true, draft: draftFromRow(row as WorkshopDraftRow) };
  });

const modeSchema = z.object({
  id: z.string().uuid(),
  style: z.enum(["simple", "scenario"]),
  hookText: z.string().max(600),
  caption: z.string().max(SCENARIO_CAPTION_MAX).optional(),
});

/** Сохраняет тип, хук и переданное описание одним обновлением своей заготовки до сборки. */
export const setPodlozhkaMode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => modeSchema.parse(d))
  .handler(async ({ data, context }): Promise<PodlozhkaResult> => {
    const db = await admin();
    const { data: row, error } = await db
      .from("workshop_drafts")
      .update({
        reel_style: data.style,
        ...cleanDraftPatch({
          hookText: data.hookText,
          ...(data.caption !== undefined ? { caption: data.caption } : {}),
        }, data.style),
        last_error: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .eq("status", "draft")
      .select(COLUMNS)
      .maybeSingle();
    if (error || !row) return { ok: false, error: "Не удалось сохранить. Ролик уже собирается или проекта нет." };
    return { ok: true, draft: draftFromRow(row as WorkshopDraftRow) };
  });
