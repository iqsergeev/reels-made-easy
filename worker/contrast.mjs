/**
 * Выбор стиля текста по яркости фона под ним. Чистые функции, без ffmpeg:
 * на вход — статистика яркости региона (luma 0–255, full range), на выход — цвета drawtext.
 *
 * Контраст считается как в WCAG: (L1 + 0.05) / (L2 + 0.05), где L — относительная яркость.
 * ffmpeg смешивает подложку с кадром в гамма-пространстве (Y'), поэтому смешиваем luma,
 * а в линейную яркость переводим уже результат.
 */

export const TARGET_CONTRAST = 4.5;
/** Фон темнее этого (90-й перцентиль, весь ролик) — «тёмный»: белый текст, тёмная подложка. */
export const DARK_MAX_LUMA = 120;
/** Фон светлее этого (10-й перцентиль, весь ролик) — «светлый»: тёмный текст, светлая подложка. */
export const LIGHT_MIN_LUMA = 160;
/** Разброс p90 − p10 больше этого — «пёстрый» фон, даже если в среднем тёмный или светлый. */
export const BUSY_SPREAD = 110;
export const MAX_BOX_ALPHA = 0.85;

const TEXT_WHITE = 255;
const TEXT_DARK = 0x11;

/** Базовые стили. dark — нынешний вид (PR #20/#24), он же запасной, если анализ не удался. */
export const BASE_STYLES = {
  dark: { name: "dark", text: TEXT_WHITE, box: 0, boxAlpha: 0.45, border: 0, borderAlpha: 0.85, borderw: 4 },
  light: { name: "light", text: TEXT_DARK, box: 255, boxAlpha: 0.6, border: 255, borderAlpha: 0.6, borderw: 2 },
  busy: { name: "busy", text: TEXT_WHITE, box: 0, boxAlpha: 0.65, border: 0, borderAlpha: 0.95, borderw: 5 },
};

/** Водяной знак мельче: подложка исходно прозрачнее, обводка тоньше. */
const WATERMARK_TWEAKS = {
  dark: { boxAlpha: 0.4, borderw: 2 },
  light: { boxAlpha: 0.55, borderw: 1 },
  busy: { boxAlpha: 0.6, borderw: 3 },
};

/** Относительная яркость (0–1) для 8-битной luma, sRGB-кривая. */
export function relativeLuminance(luma) {
  const c = Math.min(255, Math.max(0, luma)) / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function contrastRatio(lumaA, lumaB) {
  const a = relativeLuminance(lumaA);
  const b = relativeLuminance(lumaB);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/** Худший контраст текста к подложке, наложенной на фон в диапазоне [lo, hi]. */
export function worstContrast(style, lo, hi) {
  const blended = (bg) => style.boxAlpha * style.box + (1 - style.boxAlpha) * bg;
  return Math.min(contrastRatio(style.text, blended(lo)), contrastRatio(style.text, blended(hi)));
}

/** Статистика яркости по пикселям всех кадров (перцентили устойчивее min/max к шуму). */
export function lumaStats(pixels) {
  const n = pixels?.length ?? 0;
  if (!n) return null;
  const sorted = Uint8Array.from(pixels).sort();
  const at = (q) => sorted[Math.min(n - 1, Math.max(0, Math.round(q * (n - 1))))];
  let sum = 0;
  for (const v of sorted) sum += v;
  const mean = sum / n;
  let sq = 0;
  for (const v of sorted) sq += (v - mean) ** 2;
  return { mean, std: Math.sqrt(sq / n), p10: at(0.1), p90: at(0.9), min: sorted[0], max: sorted[n - 1], count: n };
}

export function classifyBackground(stats) {
  if (!stats) return "dark";
  if (stats.p90 - stats.p10 > BUSY_SPREAD) return "busy";
  if (stats.p90 <= DARK_MAX_LUMA) return "dark";
  if (stats.p10 >= LIGHT_MIN_LUMA) return "light";
  return "busy";
}

/**
 * Стиль текста для региона. Консервативно: берём перцентили по всем кадрам, поэтому если фон
 * меняется по ходу ролика, проверяется худший случай. Если контраст ниже TARGET_CONTRAST,
 * подложка плотнеет шагами по 0.05 до MAX_BOX_ALPHA.
 * stats = null (анализ не удался) → нынешний стиль без изменений.
 */
export function chooseTextStyle(stats, { kind = "hook", target = TARGET_CONTRAST } = {}) {
  const name = classifyBackground(stats);
  const base = { ...BASE_STYLES[name], ...(kind === "watermark" ? WATERMARK_TWEAKS[name] : {}) };
  if (!stats) return { ...base, contrast: null, fallback: true };
  // Для «пёстрого» фона проверяем весь диапазон, для однородного — p10..p90 с запасом.
  const lo = name === "busy" ? stats.min : stats.p10;
  const hi = name === "busy" ? stats.max : stats.p90;
  const style = { ...base };
  while (worstContrast(style, lo, hi) < target && style.boxAlpha < MAX_BOX_ALPHA) {
    style.boxAlpha = Math.min(MAX_BOX_ALPHA, Math.round((style.boxAlpha + 0.05) * 100) / 100);
  }
  return { ...style, contrast: Math.round(worstContrast(style, lo, hi) * 100) / 100, fallback: false };
}

const hex = (luma) => {
  const v = Math.round(luma);
  if (v <= 0) return "black";
  if (v >= 255) return "white";
  return `0x${v.toString(16).padStart(2, "0").repeat(3)}`;
};
const alpha = (value) => String(Math.round(value * 100) / 100);

/** Цвета для drawtext (ffmpeg 5.1: fontcolor/boxcolor/bordercolor с @alpha). */
export function drawtextColors(style) {
  return {
    fontcolor: hex(style.text),
    boxcolor: `${hex(style.box)}@${alpha(style.boxAlpha)}`,
    bordercolor: `${hex(style.border)}@${alpha(style.borderAlpha)}`,
    borderw: style.borderw,
  };
}
