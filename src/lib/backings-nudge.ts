/**
 * Мягкое напоминание про подложки (1.338): если распаковка уже пройдена, а подложек в «Цехе»
 * всё нет, в «Чате» появляется одно ненавязчивое сообщение: напомнить про подложки и предложить
 * попробовать собрать видео.
 *
 * Правила (не навязываемся):
 * - только если профиль распаковки подтверждён (author_profiles.confirmed_at) и подложек 0;
 * - не раньше чем через 24 часа после подтверждения профиля;
 * - не чаще раза в 3 дня (считаем от показа или от «Не сейчас»);
 * - закрывается крестиком или «Не сейчас»; как только подложка появилась, напоминание пропадает.
 * Память - в браузере (localStorage), как у проактивных подсказок чата.
 */
import type { ChatSectionId } from "./cabinet-chat-links";

export const NUDGE_DELAY_MS = 24 * 60 * 60 * 1000;
export const NUDGE_REPEAT_MS = 3 * 24 * 60 * 60 * 1000;

export type BackingsNudgeFacts = {
  /** Когда подтверждён профиль распаковки (ISO) или null. */
  unpackConfirmedAt: string | null;
  backings: number;
};

export type BackingsNudgeMemory = {
  /** Когда напоминание показывали в последний раз. */
  lastShownAt: number;
  /** Когда его закрыли («Не сейчас» или крестик). */
  dismissedAt: number;
};

export const EMPTY_NUDGE_MEMORY: BackingsNudgeMemory = { lastShownAt: 0, dismissedAt: 0 };

export const BACKINGS_NUDGE_RU = {
  text: "Память у тебя уже заполнена, а подложек пока нет. Если захочешь, добавь пару коротких видео, где ты в кадре, в «Производство», и попробуй собрать первый ролик - это пара нажатий.",
  add: "Добавить подложки",
  later: "Не сейчас",
  dismiss: "Скрыть напоминание",
} as const;

export const BACKINGS_NUDGE_SECTION: ChatSectionId = "studio";

export function backingsNudgeEligible(f: BackingsNudgeFacts, now: number): boolean {
  if (f.backings !== 0 || !f.unpackConfirmedAt) return false;
  const at = Date.parse(f.unpackConfirmedAt);
  if (!Number.isFinite(at)) return false;
  return now - at >= NUDGE_DELAY_MS;
}

/** Показать ли напоминание сейчас (без учёта других подсказок на экране). */
export function shouldShowBackingsNudge(
  f: BackingsNudgeFacts,
  mem: BackingsNudgeMemory,
  now: number,
): boolean {
  if (!backingsNudgeEligible(f, now)) return false;
  const last = Math.max(mem.lastShownAt, mem.dismissedAt);
  return !last || now - last >= NUDGE_REPEAT_MS;
}

export function nudgeStorageKey(userId: string): string {
  return `xreels:backings-nudge:${userId}`;
}

export function parseNudgeMemory(raw: string | null | undefined): BackingsNudgeMemory {
  if (!raw) return EMPTY_NUDGE_MEMORY;
  try {
    const v = JSON.parse(raw) as Partial<BackingsNudgeMemory> | null;
    if (!v || typeof v !== "object") return EMPTY_NUDGE_MEMORY;
    const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : 0);
    return { lastShownAt: num(v.lastShownAt), dismissedAt: num(v.dismissedAt) };
  } catch {
    return EMPTY_NUDGE_MEMORY;
  }
}
