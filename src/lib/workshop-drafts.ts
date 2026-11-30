/**
 * «Цех»: заготовки роликов, которые ещё не собраны (миграция 0054, public.workshop_drafts).
 * Заготовка = подложка + текст на видео + описание + кодовое слово + что получит подписчик.
 * «Собрать ролик» ставит её в обычную очередь сборки, готовый ролик уходит в «Библиотеку».
 * Здесь только чистые правила: типы, лимиты, очистка полей и статусы.
 */
import {
  CODE_WORD_REWARD_MAX,
  HOOK_TEXT_MAX,
  optionalCodeWord,
  optionalReward,
  sanitizeDashes,
} from "./hook-text";
import { SCENARIO_CAPTION_MAX } from "./scenario-reels";
import { UPLOAD_MAX } from "./upload-limits";

/** Сколько несобранных заготовок может лежать в цехе у одного человека. */
export const WORKSHOP_DRAFTS_MAX = 30;
/** Сколько заготовок добавляем за раз (как подложек в одной сборке хуков). */
export const WORKSHOP_ADD_MAX = 10;
/** Сколько заготовок уходит в одну сборку (лимит очереди роликов с заголовками). */
export const WORKSHOP_BUILD_CHUNK = UPLOAD_MAX;
/** Собранные заготовки показываем ещё сутки строкой «уже в библиотеке». */
export const WORKSHOP_BUILT_SHOW_MS = 24 * 60 * 60 * 1000;

export type WorkshopDraftStatus = "draft" | "building" | "built";

export type WorkshopDraft = {
  id: string;
  path: string;
  name: string;
  size: number;
  contentType: string;
  hookText: string;
  caption: string;
  codeWord: string;
  reward: string;
  status: WorkshopDraftStatus;
  batchId: string | null;
  /** Последняя сборка не удалась - заготовка снова ждёт сборки. */
  failed: boolean;
  builtAt: string | null;
  createdAt: string;
};

export type WorkshopDraftRow = {
  id: string;
  object_path: string;
  file_name: string;
  file_size: number | string;
  content_type: string;
  hook_text: string | null;
  caption: string | null;
  code_word: string | null;
  code_word_reward: string | null;
  status: string;
  batch_id: string | null;
  last_error: string | null;
  built_at: string | null;
  created_at: string;
  updated_at?: string | null;
};

export type WorkshopDraftPatch = {
  hookText?: string | undefined;
  caption?: string | undefined;
  codeWord?: string | undefined;
  reward?: string | undefined;
};

/** Текст на видео: короткие тире, без лишних пробелов, не длиннее лимита хука. */
export function cleanHookText(raw: string | null | undefined): string {
  return sanitizeDashes((raw ?? "").replace(/\s+/g, " ").trim()).slice(0, HOOK_TEXT_MAX);
}

/** Описание (подпись к посту): короткие тире, переносы строк сохраняем. */
export function cleanCaption(raw: string | null | undefined): string {
  return sanitizeDashes(
    (raw ?? "")
      .replace(/\r\n?/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim(),
  ).slice(0, SCENARIO_CAPTION_MAX);
}

/** Поля заготовки в том виде, в каком их пишем в базу. Пустое слово - ролик без кодового слова. */
export function cleanDraftPatch(patch: WorkshopDraftPatch): Record<string, string> {
  const out: Record<string, string> = {};
  if (patch.hookText !== undefined) out["hook_text"] = cleanHookText(patch.hookText);
  if (patch.caption !== undefined) out["caption"] = cleanCaption(patch.caption);
  if (patch.codeWord !== undefined) out["code_word"] = optionalCodeWord(patch.codeWord);
  if (patch.reward !== undefined)
    out["code_word_reward"] = optionalReward(patch.reward).slice(0, CODE_WORD_REWARD_MAX);
  return out;
}

function asStatus(raw: string): WorkshopDraftStatus {
  return raw === "building" || raw === "built" ? raw : "draft";
}

export function draftFromRow(row: WorkshopDraftRow): WorkshopDraft {
  return {
    id: row.id,
    path: row.object_path,
    name: row.file_name,
    size: Number(row.file_size) || 0,
    contentType: row.content_type,
    hookText: row.hook_text ?? "",
    caption: row.caption ?? "",
    codeWord: row.code_word ?? "",
    reward: row.code_word_reward ?? "",
    status: asStatus(row.status),
    batchId: row.batch_id,
    failed: Boolean(row.last_error),
    builtAt: row.built_at,
    createdAt: row.created_at,
  };
}

/**
 * Что стало с заготовкой в сборке по статусу партии.
 * ready - ролик готов (built); failed или партии больше нет - снова ждёт сборки; иначе - всё ещё собирается.
 */
export function draftAfterBatch(
  batchStatus: string | null | undefined,
): "built" | "draft" | "building" {
  if (batchStatus === "ready") return "built";
  if (batchStatus === "failed" || batchStatus == null) return "draft";
  return "building";
}

/** Можно ли собирать: на видео должен быть текст. */
export function draftReady(draft: Pick<WorkshopDraft, "hookText" | "status">): boolean {
  return draft.status === "draft" && cleanHookText(draft.hookText).length > 0;
}

/** Собранные за последние сутки - строкой «уже в библиотеке», остальные собранные не показываем. */
export function visibleDrafts(drafts: readonly WorkshopDraft[], nowMs: number): WorkshopDraft[] {
  return drafts.filter(
    (d) =>
      d.status !== "built" ||
      (d.builtAt != null && nowMs - Date.parse(d.builtAt) < WORKSHOP_BUILT_SHOW_MS),
  );
}

/** Режем список id на сборки по WORKSHOP_BUILD_CHUNK. */
export function buildChunks<T>(items: readonly T[], size: number = WORKSHOP_BUILD_CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
