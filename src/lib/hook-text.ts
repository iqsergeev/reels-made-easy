/** Хуки с кодовым словом для первых роликов.
 *
 *  Хук — текст на первом кадре. В каждом обязательно есть кодовое слово:
 *  зритель пишет его в комментариях, и автор понимает, что ролик сработал.
 *  Функции чистые: ими пользуются и сервер (генерация, запасные заготовки),
 *  и экран предпросмотра (правка руками).
 */
import { fallbackHooks, type HookLang } from "./cabinet-content";

/** Длина хука вместе с призывом. Воркер переносит строки сам. */
export const HOOK_TEXT_MAX = 140;
export const CODE_WORD_MAX = 20;
export const DEFAULT_CODE_WORD = "ГАЙД";

/** Кодовое слово: одно слово, только буквы и цифры, заглавными. */
export function normalizeCodeWord(raw: string | null | undefined): string {
  const word = (raw ?? "")
    .normalize("NFC")
    .replace(/[^\p{L}\p{N}]+/gu, "")
    .toUpperCase()
    .slice(0, CODE_WORD_MAX);
  return word || DEFAULT_CODE_WORD;
}

export function hasCodeWord(hook: string, codeWord: string): boolean {
  return hook.toUpperCase().includes(normalizeCodeWord(codeWord));
}

/** Призыв со словом: «Напиши «ГАЙД» в комментариях». */
export function codeWordCall(
  codeWord: string,
  lang: HookLang = "ru",
  tone: "ty" | "vy" = "ty",
): string {
  const word = normalizeCodeWord(codeWord);
  if (lang === "en") return `Comment “${word}”`;
  return tone === "vy" ? `Напишите «${word}» в комментариях` : `Напиши «${word}» в комментариях`;
}

/** Гарантирует кодовое слово в хуке: если его нет — дописывает призыв и укладывает в лимит. */
export function withCodeWord(
  hook: string,
  codeWord: string,
  lang: HookLang = "ru",
  tone: "ty" | "vy" = "ty",
): string {
  const text = hook.replace(/\s+/g, " ").trim();
  if (text && hasCodeWord(text, codeWord)) {
    if (text.length <= HOOK_TEXT_MAX) return text;
    const cut = `${text.slice(0, HOOK_TEXT_MAX - 1).trimEnd()}…`;
    if (hasCodeWord(cut, codeWord)) return cut;
  }
  const call = codeWordCall(codeWord, lang, tone);
  const room = HOOK_TEXT_MAX - call.length - 3;
  const head = text.length > room ? `${text.slice(0, Math.max(0, room - 1)).trimEnd()}…` : text;
  return head ? `${head.replace(/[.!?…]*$/, "")}. ${call}` : call;
}

/** Заготовки под нишу с кодовым словом — когда генерация недоступна. */
export function templateHooks(
  niche: string | null | undefined,
  codeWord: string,
  count: number,
  lang: HookLang = "ru",
  tone: "ty" | "vy" = "ty",
): string[] {
  return fallbackHooks(niche, lang, count).map((h) => withCodeWord(h, codeWord, lang, tone));
}

/** Чистит ответ модели: строки, без кавычек по краям, с кодовым словом, нужное количество. */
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
    return h ? withCodeWord(h, opts.codeWord, lang, opts.tone) : fallback[i]!;
  });
}
