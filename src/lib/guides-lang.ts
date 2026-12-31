import { normalizePathname } from "./page-meta";

/**
 * Язык статей и FAQ. Лежит отдельно от guides-meta: тот тянет все тексты статей (около 100 КБ gzip),
 * а язык адреса нужен корневому маршруту на каждой странице, в том числе в кабинете.
 */
export type FixedGuideLang = "ru" | "en";

/** Язык статей и FAQ задан адресом, а не настройкой посетителя: /en/... - английский, остальное - русский. */
export function fixedLangForPath(pathname: string): FixedGuideLang | null {
  const p = normalizePathname(pathname);
  if (p === "/en/guides" || p.startsWith("/en/guides/") || p === "/en/faq" || p === "/en/about" || p === "/en/ai") return "en";
  if (p === "/guides" || p.startsWith("/guides/") || p === "/faq" || p === "/about" || p === "/ai") return "ru";
  return null;
}
