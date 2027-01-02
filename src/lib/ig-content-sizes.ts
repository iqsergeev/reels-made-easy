/**
 * Новые размеры контента Instagram (карусель @sanyaagainst, 02.01.2027).
 * Общие константы сайта. Те же числа есть у сервера сборки в worker/ig-content-sizes.mjs,
 * совпадение проверяет src/test/ig-content-sizes.test.ts.
 *
 * Reels 1080x1920: текст, хуки, субтитры и плашки держим в безопасной зоне -
 * 250 px сверху, 420 px снизу, 140 px справа свободны.
 * Stories 1080x1920: по 250 px сверху и снизу свободны.
 * Карусели и обложки: 3:4, 1080x1440, заголовок обложки по центру.
 */

export const IG_FRAME_WIDTH = 1080;
export const IG_FRAME_HEIGHT = 1920;

export const IG_REELS_SAFE_TOP = 250;
export const IG_REELS_SAFE_BOTTOM = 420;
export const IG_REELS_SAFE_RIGHT = 140;
export const IG_REELS_SAFE_LEFT = 60;

export const IG_STORIES_SAFE_TOP = 250;
export const IG_STORIES_SAFE_BOTTOM = 250;

export const IG_REELS_SAFE_BOTTOM_Y = IG_FRAME_HEIGHT - IG_REELS_SAFE_BOTTOM;
export const IG_REELS_SAFE_RIGHT_X = IG_FRAME_WIDTH - IG_REELS_SAFE_RIGHT;

export const IG_CAROUSEL_WIDTH = 1080;
export const IG_CAROUSEL_HEIGHT = 1440;
export const IG_COVER_WIDTH = 1080;
export const IG_COVER_HEIGHT = 1440;

export const IG_REELS_SAFE_TOP_PCT = (IG_REELS_SAFE_TOP / IG_FRAME_HEIGHT) * 100;
export const IG_REELS_SAFE_BOTTOM_PCT = (IG_REELS_SAFE_BOTTOM / IG_FRAME_HEIGHT) * 100;
export const IG_REELS_SAFE_RIGHT_PCT = (IG_REELS_SAFE_RIGHT / IG_FRAME_WIDTH) * 100;

/** Формат карусели по умолчанию. */
export const IG_CAROUSEL_DEFAULT_ASPECT = "3:4" as const;

/** Высота слайда карусели по формату. Старые форматы 4:5 и 1:1 остаются доступны. */
export function carouselSlideHeight(aspect: "3:4" | "4:5" | "1:1" | string | undefined): number {
  if (aspect === "1:1") return 1080;
  if (aspect === "4:5") return 1350;
  return IG_CAROUSEL_HEIGHT;
}
