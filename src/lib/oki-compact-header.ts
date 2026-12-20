/**
 * Компактная закреплённая шапка «OKI» вверху чата.
 * - В начатом диалоге (focusedStart === false) капсула с логотипом и надписью «OKI» видна всегда.
 * - На стартовом экране нового чата при scrollTop === 0 виден полный блок «Привет, я OKI»;
 *   когда пользователь прокручивает ленту вниз и приветствие уходит к верхнему краю,
 *   сверху появляется та же компактная однострочная стеклянная капсула «OKI».
 */

export const COMPACT_OKI_HEADER_SCROLL_THRESHOLD = 56;
export const COMPACT_OKI_HEADER_HERO_BOTTOM_CUTOFF = 24;

export type CompactOkiHeaderMetrics = {
  scrollTop: number;
  /** Нижняя граница заголовка «Привет, я OKI» относительно верхнего края видимой области ленты (px). */
  heroBottomInViewport?: number | null;
  /** false - уже начатый диалог (без стартового приветствия), капсула видна всегда. */
  focusedStart?: boolean;
};

export function shouldShowCompactOkiHeader(metrics: CompactOkiHeaderMetrics): boolean {
  if (metrics.focusedStart === false) return true;
  const { scrollTop, heroBottomInViewport } = metrics;
  if (scrollTop <= 0) return false;
  if (typeof heroBottomInViewport === "number" && Number.isFinite(heroBottomInViewport)) {
    return heroBottomInViewport <= COMPACT_OKI_HEADER_HERO_BOTTOM_CUTOFF;
  }
  return scrollTop >= COMPACT_OKI_HEADER_SCROLL_THRESHOLD;
}
