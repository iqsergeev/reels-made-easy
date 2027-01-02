/**
 * Новые размеры контента Instagram (карусель @sanyaagainst, 02.01.2027).
 * Общие константы сервера сборки. Те же числа продублированы для сайта в src/lib/ig-content-sizes.ts,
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
/** Слева отдельного требования нет: оставляем прежние поля, но не меньше небольшого запаса. */
export const IG_REELS_SAFE_LEFT = 60;

export const IG_STORIES_SAFE_TOP = 250;
export const IG_STORIES_SAFE_BOTTOM = 250;

/** Нижняя граница безопасной зоны Reels (y в пикселях кадра 1080x1920). */
export const IG_REELS_SAFE_BOTTOM_Y = IG_FRAME_HEIGHT - IG_REELS_SAFE_BOTTOM;
/** Правая граница безопасной зоны Reels (x в пикселях кадра 1080x1920). */
export const IG_REELS_SAFE_RIGHT_X = IG_FRAME_WIDTH - IG_REELS_SAFE_RIGHT;

export const IG_CAROUSEL_WIDTH = 1080;
export const IG_CAROUSEL_HEIGHT = 1440;
export const IG_COVER_WIDTH = 1080;
export const IG_COVER_HEIGHT = 1440;

/** Доли кадра Reels для безопасной зоны. */
export const IG_REELS_SAFE_TOP_PCT = (IG_REELS_SAFE_TOP / IG_FRAME_HEIGHT) * 100;
export const IG_REELS_SAFE_BOTTOM_PCT = (IG_REELS_SAFE_BOTTOM / IG_FRAME_HEIGHT) * 100;
export const IG_REELS_SAFE_RIGHT_PCT = (IG_REELS_SAFE_RIGHT / IG_FRAME_WIDTH) * 100;
