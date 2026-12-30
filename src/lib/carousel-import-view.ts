/**
 * Импортированная готовая карусель (XR-CAR-014): чтение данных импорта из params.
 * Безопасно для клиента (без node:crypto).
 */
export const IMPORT_SLIDES_MIN = 2;
export const IMPORT_SLIDES_MAX = 20;
export const IMPORT_SLIDE_MAX_BYTES = 20 * 1024 * 1024;
export const IMPORTED_CAROUSEL_MODEL = "carousel-import";

export const IMPORTED_PATHS_KEY = "imported_slide_paths";
export const IMPORTED_URLS_KEY = "imported_slide_urls";
export const IMPORTED_FLAG_KEY = "imported_carousel";

function asParams(params: unknown): Record<string, unknown> | null {
  return params && typeof params === "object" && !Array.isArray(params)
    ? (params as Record<string, unknown>)
    : null;
}

/** Пути импортированных слайдов из params (сервер). */
export function importedSlidePaths(params: unknown): string[] {
  const p = asParams(params);
  const raw = p?.[IMPORTED_PATHS_KEY];
  if (!Array.isArray(raw)) return [];
  return raw.filter((x): x is string => typeof x === "string" && x.length > 0);
}

export function isImportedCarousel(params: unknown): boolean {
  const p = asParams(params);
  if (!p) return false;
  return (
    p[IMPORTED_FLAG_KEY] === true ||
    importedSlidePaths(p).length > 0 ||
    importedSlideUrls(p).length > 0
  );
}

/** Подписанные ссылки на импортированные слайды (клиент получает их в списке «Моего контента»). */
export function importedSlideUrls(params: unknown): string[] {
  const p = asParams(params);
  const raw = p?.[IMPORTED_URLS_KEY];
  if (!Array.isArray(raw)) return [];
  return raw.filter((x): x is string => typeof x === "string" && x.length > 0);
}

/** Число слайдов импортированной карусели для подписей в интерфейсе. */
export function importedSlideCount(params: unknown): number {
  return Math.max(importedSlidePaths(params).length, importedSlideUrls(params).length);
}
