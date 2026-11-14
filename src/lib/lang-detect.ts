/** Определение языка сайта: сохранённый выбор, страна, Accept-Language, часовой пояс. */

export type Lang = "ru" | "en";
export type LangSource = "saved" | "country" | "languages" | "timezone" | "default";
export type LangResolution = { lang: Lang; source: LangSource };

export type DetectLangInput = {
  saved?: string | null;
  country?: string | null;
  languages?: readonly string[];
  timeZone?: string;
};

/** Языки, для которых показываем русский (как в прежнем detectLang). */
export const RU_LANGS = ["ru", "uk", "be", "kk", "uz", "ky", "tg", "hy", "az"];

/**
 * Страны того же круга, что и RU_LANGS: RU, BY, KZ, KG, UA, UZ, TJ, AM, AZ.
 * UA включена, потому что украинский уже был в списке языков.
 */
export const CIS_COUNTRIES = new Set(["RU", "BY", "KZ", "KG", "UA", "UZ", "TJ", "AM", "AZ"]);

export const RU_ZONES = [
  "Europe/Moscow",
  "Europe/Kaliningrad",
  "Europe/Samara",
  "Europe/Volgograd",
  "Europe/Kirov",
  "Europe/Astrakhan",
  "Europe/Saratov",
  "Europe/Ulyanovsk",
  "Europe/Minsk",
  "Asia/Yekaterinburg",
  "Asia/Omsk",
  "Asia/Novosibirsk",
  "Asia/Krasnoyarsk",
  "Asia/Irkutsk",
  "Asia/Yakutsk",
  "Asia/Vladivostok",
  "Asia/Magadan",
  "Asia/Kamchatka",
  "Asia/Almaty",
  "Asia/Tashkent",
  "Asia/Bishkek",
];

export const LANG_KEY = "reels-lang";
const LANG_MAX_AGE = 60 * 60 * 24 * 365;

/** Заголовки страны: Lovable публикует на Cloudflare, плюс запасные CDN. */
export const GEO_COUNTRY_HEADERS = [
  "cf-ipcountry",
  "x-vercel-ip-country",
  "x-country-code",
  "cloudfront-viewer-country",
] as const;

const IGNORED_COUNTRIES = new Set(["", "XX", "T1", "ZZ"]);

export function normalizeCountry(value: string | null | undefined): string | null {
  const country = value?.trim().toUpperCase() ?? "";
  if (IGNORED_COUNTRIES.has(country) || !/^[A-Z]{2}$/.test(country)) return null;
  return country;
}

export function countryFromHeaders(headers: { get(name: string): string | null }): string | null {
  for (const name of GEO_COUNTRY_HEADERS) {
    const country = normalizeCountry(headers.get(name));
    if (country) return country;
  }
  return null;
}

export function countryFromRequest(request: Request): string | null {
  const fromHeaders = countryFromHeaders(request.headers);
  if (fromHeaders) return fromHeaders;
  const cfCountry = (request as Request & { cf?: { country?: string } }).cf?.country;
  return normalizeCountry(cfCountry);
}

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

function preferredSupportedLang(languages: readonly string[]): Lang | null {
  for (const tag of languages) {
    const primary = tag.toLowerCase().split("-")[0] ?? "";
    if (RU_LANGS.includes(primary)) return "ru";
    if (primary === "en") return "en";
  }
  return null;
}

/**
 * Порядок: явный сохранённый выбор > страна (geo) > языки браузера/Accept-Language
 * > часовой пояс > английский.
 */
export function resolveLang(input: DetectLangInput = {}): LangResolution {
  if (input.saved === "ru" || input.saved === "en") return { lang: input.saved, source: "saved" };

  const country = normalizeCountry(input.country);
  if (country) return { lang: CIS_COUNTRIES.has(country) ? "ru" : "en", source: "country" };

  const fromLanguages = preferredSupportedLang(input.languages ?? []);
  if (fromLanguages) return { lang: fromLanguages, source: "languages" };

  if (input.timeZone && RU_ZONES.includes(input.timeZone)) return { lang: "ru", source: "timezone" };
  return { lang: "en", source: "default" };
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
