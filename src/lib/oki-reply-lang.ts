/**
 * Язык ответа агента OKI в xReels.
 * Ссылка, @ник, почта, числа и короткое латинское сообщение сами язык не меняют.
 * По умолчанию - язык интерфейса, иначе язык переписки, иначе русский.
 */

export type OkiReplyLang = "ru" | "en";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/i;
const HANDLE_RE = /^@?[A-Za-z0-9._]{2,30}$/;
const URL_RE = /^(?:https?:\/\/|www\.)\S+$/i;
const INSTAGRAM_URL_RE = /(?:https?:\/\/)?(?:www\.)?instagram\.com\/\S+/i;
const NUMBER_RE = /^[\d\s.,:+\-/%]+$/;

/** Явная просьба сменить язык ответа. */
export function explicitOkiLangSwitch(text: string): OkiReplyLang | null {
  const t = text.trim().toLowerCase().replace(/ё/g, "е");
  if (!t) return null;
  if (
    /(?:говори|ответь|пиши|перейди|давай|можно)\s+(?:пожалуйста\s+)?(?:по-?английски|на английском)|(?:speak|reply|write|answer)\s+(?:in\s+)?english|switch to english|in english please/.test(
      t,
    )
  )
    return "en";
  if (
    /(?:говори|ответь|пиши|перейди|давай|можно)\s+(?:пожалуйста\s+)?(?:по-?русски|на русском)|(?:speak|reply|write|answer)\s+(?:in\s+)?russian|switch to russian|in russian please/.test(
      t,
    )
  )
    return "ru";
  return null;
}

/** Ввод без языка: ссылка, ник, почта, числа, короткое латинское слово. */
export function isLanguageNeutralInput(text: string): boolean {
  const t = text.trim();
  if (!t) return true;
  if (EMAIL_RE.test(t) || URL_RE.test(t) || INSTAGRAM_URL_RE.test(t)) return true;
  if (HANDLE_RE.test(t) && /[A-Za-z]/.test(t)) return true;
  if (NUMBER_RE.test(t)) return true;
  if (/^[A-Za-z0-9._-]{1,40}$/.test(t)) return true;
  return false;
}

export function conversationOkiLang(texts: readonly string[] | undefined): OkiReplyLang | null {
  const joined = (texts ?? []).join("\n");
  if (!joined.trim()) return null;
  const cyr = (joined.match(/[а-яё]/gi) ?? []).length;
  if (cyr > 0) return "ru";
  const words = joined.match(/\b[A-Za-z]{3,}\b/g) ?? [];
  if (words.length >= 4) return "en";
  return null;
}

export function resolveOkiReplyLang(input: {
  question: string;
  uiLang?: OkiReplyLang | null;
  prior?: readonly string[];
}): OkiReplyLang {
  const switched = explicitOkiLangSwitch(input.question);
  if (switched) return switched;
  if (/[а-яё]/i.test(input.question)) return "ru";
  if (input.uiLang === "ru" || input.uiLang === "en") return input.uiLang;
  const conv = conversationOkiLang(input.prior);
  if (isLanguageNeutralInput(input.question)) return conv ?? "ru";
  if (conv) return conv;
  const words = input.question.trim().split(/\s+/).filter(Boolean);
  if (/[a-z]/i.test(input.question) && words.length >= 3) return "en";
  return "ru";
}

export function okiNetworkErrorText(lang: OkiReplyLang): string {
  return lang === "en"
    ? "The connection dropped. Check the internet or VPN and tap Try again."
    : "Связь оборвалась. Проверь интернет или VPN и нажми «Попробовать ещё раз».";
}

export function okiLanguagePromptRule(lang: OkiReplyLang): string {
  return lang === "en"
    ? "Always reply in English, the user's interface language. A link, @handle, email, numbers or a short Latin message is not a reason to change language. Switch language only if the user explicitly asks. Informal you, short dash - only, never a long dash."
    : "Всегда отвечай по-русски, на языке интерфейса человека. Ссылка, @ник, почта, числа или короткое латинское сообщение - не повод переходить на английский. Меняй язык только если человек явно попросил. На «ты», только короткое тире «-», никогда длинное тире.";
}
