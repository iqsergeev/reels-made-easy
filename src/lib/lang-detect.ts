/** Определение языка сайта: сохранённый выбор, системный язык, иначе русский. */

export type Lang = "ru" | "en";
export type LangSource = "saved" | "languages" | "default";
export type LangResolution = { lang: Lang; source: LangSource };

export type DetectLangInput = {
  saved?: string | null;
  languages?: readonly string[];
};

/** В приложении есть только русский и английский. Эти языки на первом месте в списке системы тоже открывают русский. */
export const RU_LANGS = ["ru", "uk", "be", "kk", "uz", "ky", "tg", "hy", "az"];

export const LANG_KEY = "reels-lang";
const LANG_MAX_AGE = 60 * 60 * 24 * 365;

/** Разбирает Accept-Language в список тегов по убыванию q. */
export function parseAcceptLanguage(header: string | null | undefined): string[] {
  if (!header) return [];
  return header
    .split(",")
    .map((part) => {
      const [rawTag, ...params] = part.trim().split(";");
      const qParam = params.find((param) => param.trim().startsWith("q="));
      const quality = qParam ? Number(qParam.trim().slice(2)) : 1;
      return { tag: (rawTag ?? "").trim(), quality: Number.isFinite(quality) ? quality : 0 };
    })
    .filter((item) => item.tag && item.quality > 0)
    .sort((a, b) => b.quality - a.quality)
    .map((item) => item.tag);
}

export function parseLangCookie(cookieHeader: string | null | undefined): Lang | null {
  if (!cookieHeader) return null;
  const match = /(?:^|;\s*)reels-lang=(ru|en)(?:;|$)/i.exec(cookieHeader);
  const value = match?.[1]?.toLowerCase();
  return value === "ru" || value === "en" ? value : null;
}

/**
 * Берём только первый (самый приоритетный) язык системы / Accept-Language.
 * Если ниже в списке есть английский, его не используем: браузеры часто
 * добавляют en сами, даже когда человек его не выбирал.
 */
export function preferredSupportedLang(languages: readonly string[]): Lang | null {
  const tag = languages[0];
  if (!tag) return null;
  const primary = tag.toLowerCase().split("-")[0] ?? "";
  if (primary === "en") return "en";
  if (RU_LANGS.includes(primary)) return "ru";
  return null;
}

/**
 * Порядок: явный сохранённый выбор > системный язык / Accept-Language
 * > русский (если языка нет или он не поддержан).
 */
export function resolveLang(input: DetectLangInput = {}): LangResolution {
  if (input.saved === "ru" || input.saved === "en") return { lang: input.saved, source: "saved" };

  const fromLanguages = preferredSupportedLang(input.languages ?? []);
  if (fromLanguages) return { lang: fromLanguages, source: "languages" };

  return { lang: "ru", source: "default" };
}

export function detectLang(input: DetectLangInput = {}): Lang {
  return resolveLang(input).lang;
}

export function readSavedLang(): Lang | null {
  if (typeof document !== "undefined") {
    const fromCookie = parseLangCookie(document.cookie);
    if (fromCookie) return fromCookie;
  }
  try {
    if (typeof localStorage === "undefined") return null;
    const saved = localStorage.getItem(LANG_KEY);
    return saved === "ru" || saved === "en" ? saved : null;
  } catch {
    return null;
  }
}

/** Пишет явный выбор в cookie (для SSR) и в localStorage. */
export function persistLang(lang: Lang): void {
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {
    /* ignore */
  }
  if (typeof document === "undefined") return;
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${LANG_KEY}=${lang}; Path=/; Max-Age=${LANG_MAX_AGE}; SameSite=Lax${secure}`;
}
