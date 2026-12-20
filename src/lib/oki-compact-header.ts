/**
 * Компактная закреплённая шапка «OKI» на стартовом экране нового чата.
 * При scrollTop === 0 виден полный блок «Привет, я OKI».
 * Когда пользователь прокручивает ленту вниз и приветствие уходит к верхнему краю,
 * сверху появляется компактная однострочная стеклянная капсула с логотипом и надписью «OKI».
 */

export const COMPACT_OKI_HEADER_SCROLL_THRESHOLD = 56;
export const COMPACT_OKI_HEADER_HERO_BOTTOM_CUTOFF = 24;

export type CompactOkiHeaderMetrics = {
  scrollTop: number;
  /** Нижняя граница заголовка «Привет, я OKI» относительно верхнего края видимой области ленты (px). */
  heroBottomInViewport?: number | null;
};

export function shouldShowCompactOkiHeader(metrics: CompactOkiHeaderMetrics): boolean {
  const { scrollTop, heroBottomInViewport } = metrics;
  if (scrollTop <= 0) return false;
  if (typeof heroBottomInViewport === "number" && Number.isFinite(heroBottomInViewport)) {
    return heroBottomInViewport <= COMPACT_OKI_HEADER_HERO_BOTTOM_CUTOFF;
  }
  return scrollTop >= COMPACT_OKI_HEADER_SCROLL_THRESHOLD;
}
