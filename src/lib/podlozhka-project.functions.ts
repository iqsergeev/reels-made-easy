/**
 * «Подложка»: серверные функции общего проекта чата OKI.
 * Видео из чата или библиотеки «Подложки» (user_overlays) переносим в хранилище подложек
 * и создаём заготовку workshop_drafts для сборки ролика прямо в чате.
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
import { cleanPodlozhkaCaption, fallbackPodlozhkaCaption } from "./podlozhka-caption";
import { composeOverlayHookText, OVERLAY_EXTRA_TEXT_MAX } from "./oki-overlay-hooks";
import { generateScenarioScriptForUser, loadScenarioAuthorContext, OVERLAYS_BUCKET, type UserOverlayRow } from "./overlays.server";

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
  extraText: z.string().max(OVERLAY_EXTRA_TEXT_MAX).nullable().optional(),
  style: z.enum(["simple", "scenario"]),
});

/** Чат: видео из «+» становится подложкой и заготовкой для сборки ролика. */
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
      return { ok: false, error: `В очереди можно держать до ${WORKSHOP_DRAFTS_MAX} заготовок. Собери или удали лишние.` };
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
        ...cleanDraftPatch({ hookText: data.style === "simple" && data.extraText ? composeOverlayHookText(data.hookText, data.extraText) : data.hookText }, data.style),
      })
      .select(COLUMNS)
      .single();
    if (error || !row) {
      await db.storage.from(REACH_SOURCE_BUCKET).remove([path]);
      return { ok: false, error: "Не удалось создать проект. Попробуй ещё раз." };
    }
    return { ok: true, draft: draftFromRow(row as WorkshopDraftRow) };
  });

const startFromOverlaySchema = z.object({
  overlayId: z.string().uuid(),
  hookText: z.string().max(600),
  caption: z.string().max(SCENARIO_CAPTION_MAX).optional(),
  extraText: z.string().max(OVERLAY_EXTRA_TEXT_MAX).nullable().optional(),
  style: z.enum(["simple", "scenario"]),
});

/** Создаёт заготовку ролика напрямую из подложки пользователя (user_overlays) и обновляет счётчик использований. */
export const startPodlozhkaFromOverlay = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => startFromOverlaySchema.parse(d))
  .handler(async ({ data, context }): Promise<PodlozhkaResult> => {
    const userId = context.userId;
    const db = await admin();
    const { data: overlayData } = await db
      .from("user_overlays")
      .select("*")
      .eq("id", data.overlayId)
      .eq("user_id", userId)
      .is("deleted_at", null)
      .maybeSingle();
    const overlay = overlayData as UserOverlayRow | null;
    if (!overlay) return { ok: false, error: "Подложка не найдена или нет доступа." };

    const path = chatBackingPath(userId, overlay.file_name || "video.mp4", Date.now(), Math.random().toString(36).slice(2, 8));
    let fileSize = overlay.file_size ?? 0;
    // Сначала пробуем серверную копию между бакетами (мгновенно и без прокачки крупных .mov через память сервера).
    const copied = await db.storage
      .from(OVERLAYS_BUCKET)
      .copy(overlay.file_path, path, { destinationBucket: REACH_SOURCE_BUCKET });
    if (copied.error) {
      const file = await db.storage.from(OVERLAYS_BUCKET).download(overlay.file_path);
      if (file.error || !file.data) return { ok: false, error: "Не получилось взять подложку. Попробуй загрузить ещё раз." };
      fileSize = overlay.file_size ?? file.data.size;
      const up = await db.storage
        .from(REACH_SOURCE_BUCKET)
        .upload(path, file.data, { contentType: overlay.content_type || "video/mp4", upsert: false });
      if (up.error) {
        console.error("[podlozhka] overlay backing upload failed", copied.error.message, up.error.message);
        return { ok: false, error: "Не получилось подготовить подложку к сборке." };
      }
    }

    const { data: row, error } = await db
      .from("workshop_drafts")
      .insert({
        user_id: userId,
        object_path: path,
        file_name: overlay.file_name || "video.mp4",
        file_size: fileSize,
        content_type: overlay.content_type || "video/mp4",
        reel_style: data.style,
        ...cleanDraftPatch({
          hookText: data.style === "simple" && data.extraText ? composeOverlayHookText(data.hookText, data.extraText) : data.hookText,
          ...(data.caption ? { caption: data.caption } : {}),
        }, data.style),
      })
      .select(COLUMNS)
      .single();
    if (error || !row) {
      await db.storage.from(REACH_SOURCE_BUCKET).remove([path]);
      return { ok: false, error: "Не удалось создать проект из подложки." };
    }

    await db
      .from("user_overlays")
      .update({ used_count: (overlay.used_count ?? 0) + 1, last_used_at: new Date().toISOString() })
      .eq("id", overlay.id)
      .eq("user_id", userId);

    return { ok: true, draft: draftFromRow(row as WorkshopDraftRow) };
  });

const modeSchema = z.object({
  id: z.string().uuid(),
  style: z.enum(["simple", "scenario"]),
  hookText: z.string().max(600),
  extraText: z.string().max(OVERLAY_EXTRA_TEXT_MAX).nullable().optional(),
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
          hookText: data.style === "simple" && data.extraText ? composeOverlayHookText(data.hookText, data.extraText) : data.hookText,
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

const captionSchema = z.object({
  id: z.string().uuid(),
  hookText: z.string().max(600),
  style: z.enum(["simple", "scenario"]),
  lang: z.enum(["ru", "en"]),
  topic: z.string().max(300).default(""),
});

/**
 * Автоописание к ролику из чата: в сценарном режиме строит полное 6-блочное описание (1400-1950 знаков)
 * с учётом tone of voice и рода деятельности из памяти аккаунта; в простом - короткую подпись.
 */
export const generatePodlozhkaCaption = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => captionSchema.parse(d))
  .handler(async ({ data, context }): Promise<{ ok: boolean; caption: string; onScreen?: string; hook?: string }> => {
    const userId = (context as { userId: string }).userId;
    const db = await admin();

    if (data.style === "scenario" && data.lang === "ru") {
      const author = await loadScenarioAuthorContext(db, userId);
      const res = await generateScenarioScriptForUser({
        userId,
        topic: data.topic || data.hookText,
        author,
      });
      const caption = res.script.caption.slice(0, SCENARIO_CAPTION_MAX);
      await db.from("workshop_drafts").update({ caption }).eq("id", data.id).eq("user_id", userId);
      return { ok: true, caption, onScreen: res.script.onScreen, hook: res.script.hook };
    }

    let caption = "";
    try {
      const { callAiModelText } = await import("./ai-model-call.server");
      const { SMART_FAST } = await import("./ai-models");
      const ru = data.lang === "ru";
      const instructions = ru
        ? "Ты пишешь описание к короткому вертикальному ролику для Instagram Reels. 2-4 коротких абзаца на русском: зацепка, суть, призыв к действию (сохранить, написать в комментариях). Обращайся на «ты». Только короткое тире -, никогда длинное. Никогда не выдумывай биографию, сроки, эксперименты или чужие слова, которых нет в тексте на кадре или теме. Без хэштегов, без кавычек, без эмодзи в начале. До 600 символов. Верни только текст описания."
        : "Write a caption for a short vertical Instagram Reel: 2-4 short paragraphs - hook, point, call to action. No hashtags, no quotes. Up to 600 characters. Return only the caption.";
      const input = (ru ? "Текст на кадре: " : "On-screen text: ") + data.hookText + "\n" + (ru ? "Тема: " : "Topic: ") + (data.topic || "-") + "\n" + (ru ? "Тип: " : "Type: ") + data.style;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 15000);
      try {
        caption = cleanPodlozhkaCaption(
          await callAiModelText({ call: SMART_FAST, instructions, input, maxOutputTokens: 400, signal: ctrl.signal, userId, kind: "podlozhka-caption", preferOpenAi: true, requirePaid: false }),
          SCENARIO_CAPTION_MAX,
        );
      } finally {
        clearTimeout(timer);
      }
    } catch {
      console.warn("Podlozhka caption generation unavailable");
    }
    if (!caption) caption = fallbackPodlozhkaCaption(data.hookText, data.topic, data.lang).slice(0, SCENARIO_CAPTION_MAX);
    await db.from("workshop_drafts").update({ caption }).eq("id", data.id).eq("user_id", userId);
    return { ok: true, caption };
  });
