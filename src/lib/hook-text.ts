/** Хук и подпись с кодовым словом.
 *
 *  Хук — текст на первом кадре. Призыв написать кодовое слово в комментариях
 *  живёт только в подписи к ролику (caption), на видео его нет.
 *  Функции чистые: ими пользуются сервер (генерация, запасные заготовки, публикация)
 *  и экран предпросмотра (правка руками).
 */
import { fallbackHooks, type HookLang } from "./cabinet-content";

/** Длина хука на видео. Воркер переносит строки сам. */
export const HOOK_TEXT_MAX = 140;
export const CODE_WORD_MAX = 20;
export const DEFAULT_CODE_WORD = "ГАЙД";

/** Нормализует слово, не подставляя значение по умолчанию. Пустая строка — слова нет. */
export function optionalCodeWord(raw: string | null | undefined): string {
  return (raw ?? "")
    .normalize("NFC")
    .replace(/[^\p{L}\p{N}]+/gu, "")
    .toUpperCase()
    .slice(0, CODE_WORD_MAX);
}

/** Кодовое слово в режиме «одно на все»: пустое поле становится ГАЙД. */
export function normalizeCodeWord(raw: string | null | undefined): string {
  return optionalCodeWord(raw) || DEFAULT_CODE_WORD;
}

export function hasCodeWord(hook: string, codeWord: string): boolean {
  return hook.toUpperCase().includes(normalizeCodeWord(codeWord));
}

/** Призыв со словом: «Напиши «ГАЙД» в комментариях». Только для подписи, не для видео. */
export function codeWordCall(
  codeWord: string,
  lang: HookLang = "ru",
  tone: "ty" | "vy" = "ty",
): string {
  const word = normalizeCodeWord(codeWord);
  if (lang === "en") return `Comment “${word}”`;
  return tone === "vy" ? `Напишите «${word}» в комментариях` : `Напиши «${word}» в комментариях`;
}

/** Хвостовой призыв, который модель иногда дописывает в хук. */
const TRAILING_CALL =
  /(?:(?<=[.!?…])\s*)?(?:Напиши(?:те)?\s+[«""“”']([\p{L}\p{N}]+)[»""“”']\s+в\s+комментариях|Comment\s+[“”""«']([\p{L}\p{N}]+)[”""»'])\s*[.!?…]*$/iu;

/** Кодовое слово из хвостового призыва, если он уже есть в тексте хука. */
export function extractTrailingCallWord(hook: string): string {
  const m = hook.replace(/\s+/g, " ").trim().match(TRAILING_CALL);
  return (m?.[1] || m?.[2] || "").toUpperCase();
}

/** Слово для подписи: из ролика, иначе из старого хука, если в нём уже был призыв. */
export function captionWord(hook: string, assetWord?: string | null): string {
  return optionalCodeWord(assetWord) || extractTrailingCallWord(hook);
}

/** Убирает хвостовой призыв «напиши слово в комментариях», если он уже есть в тексте. */
export function stripCodeWordCall(hook: string): string {
  return hook.replace(/\s+/g, " ").trim().replace(TRAILING_CALL, "").trim();
}

/** Текст для наложения на видео: без призыва, в пределах лимита. */
export function hookForVideo(hook: string): string {
  const text = stripCodeWordCall(hook);
  if (text.length <= HOOK_TEXT_MAX) return text;
  return `${text.slice(0, HOOK_TEXT_MAX - 1).trimEnd()}…`;
}

/** Подпись к ролику: хук и ниже призыв с кодовым словом. */
export function reelCaption(
  hook: string,
  codeWord: string,
  lang: HookLang = "ru",
  tone: "ty" | "vy" = "ty",
): string {
  const head = hookForVideo(hook);
  const word = optionalCodeWord(codeWord);
  if (!word) return head;
  const call = codeWordCall(word, lang, tone);
  return head ? `${head}\n\n${call}` : call;
}

/** Заготовки под нишу — когда генерация недоступна. Без призыва: он уйдёт в подпись. */
export function templateHooks(
  niche: string | null | undefined,
  _codeWord: string,
  count: number,
  lang: HookLang = "ru",
  _tone?: "ty" | "vy",
): string[] {
  return fallbackHooks(niche, lang, count).map((h) => hookForVideo(h));
}

/** Чистит ответ модели: строки, без кавычек по краям, без призыва, нужное количество. */
export function finalizeHooks(
  raw: unknown[],
  opts: {
    niche: string | null;
    codeWord: string;
    count: number;
    lang?: HookLang;
    tone?: "ty" | "vy";
  },
): string[] {
  const lang = opts.lang ?? "ru";
  const fallback = templateHooks(opts.niche, opts.codeWord, opts.count, lang, opts.tone);
  return Array.from({ length: opts.count }, (_, i) => {
    const h =
      typeof raw[i] === "string" ? (raw[i] as string).trim().replace(/^["«]|["»]$/g, "") : "";
    return h ? hookForVideo(h) : fallback[i]!;
  });
}
