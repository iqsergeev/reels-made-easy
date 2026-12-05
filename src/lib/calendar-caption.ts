/** Подпись и кодовое слово ролика в календаре.

 *  Подпись к посту (описание) — оффер и призыв, без повтора хука (reelCaption).
 *  Своя подпись — колонка reel_batch_outputs.caption (миграция 0017).
 *  Кодовое слово — reel_batch_assets.code_word (0013).
 *  Оффер «что получит подписчик» — reel_batch_assets.code_word_reward (0018).
 *  Менять можно только будущие ролики, ещё не отправленные в Zernio.
 */
import { LOCKED_PUBLISH_STATUSES } from "./calendar-slots";
import type { HookLang } from "./cabinet-content";
import { codeWordCall, optionalCodeWord, optionalReward, reelCaption, sanitizeDashes, stripLeadingHook } from "./hook-text";

/** Лимит Instagram на подпись к посту. */
export const CAPTION_MAX = 2200;

export type CalendarEditBlock = "published" | "scheduled" | "past";

/** Почему карточку нельзя менять: уже в Zernio / опубликована / время прошло. */
export function calendarEditBlock(
  item: { scheduledFor: string; publishStatus: string },
  now: Date | number = Date.now(),
): CalendarEditBlock | null {
  if (item.publishStatus === "published") return "published";
  if ((LOCKED_PUBLISH_STATUSES as readonly string[]).includes(item.publishStatus)) return "scheduled";
  // Ролик без слота (ждёт проверки в «Цехе» или «Ещё не в плане») править можно.
  if (!item.scheduledFor) return null;
  const when = Date.parse(item.scheduledFor);
  const nowMs = typeof now === "number" ? now : now.getTime();
  if (!Number.isFinite(when) || when <= nowMs) return "past";
  return null;
}

export function isCalendarReelEditable(
  item: { scheduledFor: string; publishStatus: string },
  now: Date | number = Date.now(),
): boolean {
  return calendarEditBlock(item, now) === null;
}

/**
 * Подпись для карточки и публикации: своя (без хука в начале) или оффер + призыв.
 * Хук с ролика в описание не ставим: он уже на видео.
 */
export function displayReelCaption(
  hook: string,
  codeWord: string,
  stored: string | null | undefined,
  lang: HookLang = "ru",
  tone: "ty" | "vy" = "ty",
  reward?: string | null,
  fallback?: string | null,
): string {
  const custom = sanitizeDashes((stored ?? "").trim());
  const body = custom ? stripLeadingHook(custom, hook) : reelCaption(hook, codeWord, lang, tone, reward);
  return sanitizeDashes(body.trim() ? body : (fallback ?? "").trim());
}

/** Хук на ролике не дублируем в описании, в том числе у охватных. */
export function reelCaptionFallback(_kind?: string | null, _hook?: string): string | undefined {
  return undefined;
}

/**
 * Что писать в reel_batch_outputs.caption: null — подпись как из слова и оффера
 * (пустое поле или текст совпал с вычисленным), иначе свой текст.
 */
export function storedCaptionValue(
  draft: string,
  hook: string,
  codeWord: string,
  lang: HookLang = "ru",
  tone: "ty" | "vy" = "ty",
  reward?: string | null,
): string | null {
  const caption = sanitizeDashes(draft.trim()).slice(0, CAPTION_MAX);
  if (!caption) return null;
  const computed = reelCaption(hook, codeWord, lang, tone, reward);
  return stripLeadingHook(caption, hook) === computed || caption === computed ? null : caption;
}

/**
 * Если в подписи ещё вычисленный текст или старый призыв — подставляет новое слово.
 * Свою подпись без призыва не переписывает.
 */
export function syncCaptionWord(
  caption: string,
  hook: string,
  previousWord: string,
  nextWord: string,
  lang: HookLang = "ru",
  tone: "ty" | "vy" = "ty",
  previousReward?: string | null,
  nextReward?: string | null,
): string {
  const from = optionalCodeWord(previousWord);
  const to = optionalCodeWord(nextWord);
  const fromGift = optionalReward(previousReward);
  const toGift = optionalReward(nextReward);
  const current = sanitizeDashes(caption).trim();
  const stripped = stripLeadingHook(current, hook);
  const previousComputed = reelCaption(hook, from, lang, tone, fromGift);
  const nextComputed = reelCaption(hook, to, lang, tone, toGift);
  if (!current || current === previousComputed || stripped === previousComputed || !stripped) {
    return nextComputed;
  }
  const oldCall = from ? codeWordCall(from, lang, tone, fromGift) : "";
  const newCall = to ? codeWordCall(to, lang, tone, toGift) : "";
  if (oldCall && (current.includes(oldCall) || stripped.includes(oldCall))) {
    const next = (newCall ? current.replace(oldCall, newCall) : current.replace(oldCall, "")).trim();
    return sanitizeDashes(next.replace(/\n{3,}/g, "\n\n"));
  }
  return sanitizeDashes(caption);
}

/** Когда в карточке показывать «Показать полностью»: больше трёх строк или длинный текст. */
export function captionNeedsExpand(text: string): boolean {
  const trimmed = text.replace(/\s+$/u, "");
  if (!trimmed) return false;
  return trimmed.split("\n").length > 3 || trimmed.length > 180;
}

/** Ассеты партии в порядке создания — индекс 0 соответствует sequence 1. */
export function groupAssetsByBatch<T extends { batch_id: string }>(rows: readonly T[]): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const list = map.get(row.batch_id) ?? [];
    list.push(row);
    map.set(row.batch_id, list);
  }
  return map;
}

export function assetWordAt(
  assets: readonly { code_word?: string | null }[] | null | undefined,
  sequence: number,
): string | null {
  return assets?.[(sequence || 1) - 1]?.code_word ?? null;
}

export function assetRewardAt(
  assets: readonly { code_word_reward?: string | null }[] | null | undefined,
  sequence: number,
): string {
  return optionalReward(assets?.[(sequence || 1) - 1]?.code_word_reward);
}
