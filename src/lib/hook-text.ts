/** Хук и подпись с кодовым словом.

 *  Хук — текст на первом кадре (заголовок ролика). Призыв написать кодовое слово
 *  живёт только в подписи к ролику (описание), на видео его нет.
 *  Подпись — оффер («что получит подписчик») и призыв, без повтора хука.
 *  В хуках, заголовках и описаниях только короткое тире (-), не длинное (—) и не среднее (–).
 *  Функции чистые: ими пользуются сервер (генерация, запасные заготовки, публикация)
 *  и экран предпросмотра (правка руками).
 */
import { fallbackHooks, type HookLang } from "./cabinet-content";
import { humanizeHook } from "./humanize-text";
import { wordsToDigits } from "./hook-stat";

/** Длина хука на видео. Воркер переносит строки сам. */
export const HOOK_TEXT_MAX = 140;
export const CODE_WORD_MAX = 20;
export const CODE_WORD_REWARD_MAX = 80;
export const DEFAULT_CODE_WORD = "ГАЙД";

/** Длинное (em), среднее (en) и родственные тире — в пользовательском тексте заменяем на короткое. */
const LONG_DASHES = /[\u2012\u2013\u2014\u2015]/g;

/** Заменяет длинное и среднее тире на « - », не трогая дефис в словах вроде «прайс-лист». */
export function sanitizeDashes(text: string): string {
  return (text ?? "")
    .replace(LONG_DASHES, " - ")
    .replace(/[ \t]+-[ \t]+/g, " - ")
    .replace(/[ \t]{2,}/g, " ");
}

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

/** «Что получит подписчик»: обрезаем, тире короткие. Пустая строка — оффера нет. */
export function optionalReward(raw: string | null | undefined): string {
  return sanitizeDashes((raw ?? "").replace(/\s+/g, " ").trim()).slice(0, CODE_WORD_REWARD_MAX);
}

export function hasCodeWord(hook: string, codeWord: string): boolean {
  return hook.toUpperCase().includes(normalizeCodeWord(codeWord));
}

/** Призыв со словом. С оффером: «Напиши «ГАЙД» в комментарии - пришлю прайс-лист». Только для подписи. */
export function codeWordCall(
  codeWord: string,
  lang: HookLang = "ru",
  tone: "ty" | "vy" = "ty",
  reward?: string | null,
): string {
  const word = normalizeCodeWord(codeWord);
  const gift = optionalReward(reward);
  if (lang === "en") {
    return gift ? `Comment “${word}” - I'll send ${gift}` : `Comment “${word}”`;
  }
  const write = tone === "vy" ? "Напишите" : "Напиши";
  if (gift) return `${write} «${word}» в комментарии - пришлю ${gift}`;
  return `${write} «${word}» в комментариях`;
}

/** Хвостовой призыв, который модель иногда дописывает в хук (старый и новый вид). */
const TRAILING_CALL =
  /(?:(?<=[.!?…])\s*)?(?:Напиши(?:те)?\s+[«""“”']([\p{L}\p{N}]+)[»""“”']\s+в\s+комментари(?:ях|и)(?:\s+-\s+пришлю\s+[^\n]+)?|Comment\s+[“”""«']([\p{L}\p{N}]+)[”""»'](?:\s+-\s+I'll send\s+[^\n]+)?)\s*[.!?…]*$/iu;

/** Кодовое слово из хвостового призыва, если он уже есть в тексте хука. */
export function extractTrailingCallWord(hook: string): string {
  const m = sanitizeDashes(hook).replace(/\s+/g, " ").trim().match(TRAILING_CALL);
  return (m?.[1] || m?.[2] || "").toUpperCase();
}

/** Слово для подписи: из ролика, иначе из старого хука, если в нём уже был призыв. */
export function captionWord(hook: string, assetWord?: string | null): string {
  return optionalCodeWord(assetWord) || extractTrailingCallWord(hook);
}

/** Убирает хвостовой призыв «напиши слово в комментариях», если он уже есть в тексте. */
export function stripCodeWordCall(hook: string): string {
  return sanitizeDashes(hook).replace(/\s+/g, " ").trim().replace(TRAILING_CALL, "").trim();
}

/** Длина хука-истории у «Сценарных роликов» (src/lib/scenario-reels.ts, SCENARIO_HOOK_MAX). */
export const HOOK_SCENARIO_MAX = 220;

/** Текст для наложения на видео: без призыва, короткие тире, в пределах лимита.
 *  max - HOOK_SCENARIO_MAX для сценарных роликов и для показа уже сохранённых хуков. */
export function hookForVideo(hook: string, max: number = HOOK_TEXT_MAX): string {
  const text = humanizeHook(stripCodeWordCall(hook));
  if (text.length <= max) return text;
  return `${text.slice(0, max - 3).trimEnd()}...`;
}

/** Убирает хук из начала сохранённой подписи, чтобы на карточке и в Zernio не повторять заголовок. */
export function stripLeadingHook(caption: string, hook: string): string {
  const text = sanitizeDashes(caption).trim();
  const heads = [hookForVideo(hook), hookForVideo(hook, HOOK_SCENARIO_MAX), sanitizeDashes(hook).trim(), (hook ?? "").trim()].filter(Boolean);
  if (!text) return text;
  for (const head of heads) {
    if (text === head) return "";
    if (text.startsWith(head)) return text.slice(head.length).replace(/^\s+/u, "").trim();
  }
  return text;
}

/** Подпись к ролику: оффер и призыв, без хука. */
export function reelCaption(
  hook: string,
  codeWord: string,
  lang: HookLang = "ru",
  tone: "ty" | "vy" = "ty",
  reward?: string | null,
): string {
  void hook;
  const word = optionalCodeWord(codeWord);
  const gift = optionalReward(reward);
  if (!word) return gift;
  return sanitizeDashes(codeWordCall(word, lang, tone, gift));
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

/** Чистит ответ модели: строки, без кавычек по краям, без призыва, короткие тире, нужное количество. */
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
    return h ? hookForVideo(wordsToDigits(h)) : fallback[i]!;
  });
}
