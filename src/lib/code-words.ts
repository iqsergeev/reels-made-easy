/** Кодовые слова для партии: одно на все, своё у каждого или без слова.
 *
 *  Кодовое слово выбирают при создании партии. Режим хранится в
 *  profiles.code_word_mode (миграция 0013; значение none — миграция 0014).
 *  Функции чистые: ими пользуются экран хуков, загрузка и сервер.
 */
import type { HookLang } from "./cabinet-content";
import { hookForVideo, normalizeCodeWord, optionalCodeWord, optionalReward } from "./hook-text";

export type CodeWordMode = "single" | "per_reel" | "none";
export const CODE_WORD_MODES: readonly CodeWordMode[] = ["none", "single", "per_reel"];

export function isCodeWordMode(value: unknown): value is CodeWordMode {
  return value === "single" || value === "per_reel" || value === "none";
}

/** Режим из базы: всё незнакомое (или колонки ещё нет) - «без кодового слова». */
export function parseCodeWordMode(value: unknown): CodeWordMode {
  return isCodeWordMode(value) ? value : "none";
}

/**
 * Итоговое слово для каждого ролика.
 * none — пустые строки (без призыва);
 * single — у всех слово «на все»;
 * per_reel — своё слово ролика, а если его не ввели — слово «на все»
 * (а без него — слово по умолчанию).
 */
export function resolveCodeWords(
  mode: CodeWordMode,
  single: string,
  perReel: readonly (string | null | undefined)[],
  count: number,
): string[] {
  if (mode === "none") return Array.from({ length: count }, () => "");
  const base = normalizeCodeWord(single);
  return Array.from({ length: count }, (_, i) => {
    if (mode === "single") return base;
    const own = (perReel[i] ?? "").trim();
    return own ? normalizeCodeWord(own) : base;
  });
}

/** Меняет кодовое слово в хуке, если оно там есть, и снимает хвостовой призыв — он только в подписи. */
export function retargetHook(
  hook: string,
  previous: string,
  next: string,
  lang: HookLang = "ru",
  tone: "ty" | "vy" = "ty",
): string {
  const from = optionalCodeWord(previous);
  const to = optionalCodeWord(next);
  if (!from || !to || from === to) return hookForVideo(hook);
  // Меняем только само слово заглавными (так оно стоит в хуке), а не обычное слово
  // в тексте: «Секретное меню» не должно стать «Секретное СЕКРЕТ».
  const swapped = hook.replace(
    new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(from)}(?![\\p{L}\\p{N}])`, "gu"),
    to,
  );
  return hookForVideo(swapped);
}

/** Хуки, написанные под одно слово, переводит на слова конкретных роликов. */
/**
 * Оффер «что получит подписчик» для каждого ролика.
 * none — пустые строки; single — одно значение на все;
 * per_reel — своё, а если пусто — значение «на все».
 */
export function resolveRewards(
  mode: CodeWordMode,
  single: string,
  perReel: readonly (string | null | undefined)[],
  count: number,
): string[] {
  if (mode === "none") return Array.from({ length: count }, () => "");
  const base = optionalReward(single);
  return Array.from({ length: count }, (_, i) => {
    if (mode === "single") return base;
    return optionalReward(perReel[i]) || base;
  });
}

export function applyCodeWords(
  hooks: readonly string[],
  base: string,
  words: readonly string[] | undefined,
  lang: HookLang = "ru",
  tone: "ty" | "vy" = "ty",
): string[] {
  if (!words?.length) return hooks.map((h) => hookForVideo(h));
  return hooks.map((h, i) => retargetHook(h, base, words[i] ?? "", lang, tone));
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
