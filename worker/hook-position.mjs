import { IG_REELS_SAFE_BOTTOM_Y, IG_REELS_SAFE_TOP, IG_FRAME_HEIGHT } from "./ig-content-sizes.mjs";

/**
 * Позиция и вид плашки хука, выбранные человеком в превью («Цех»): text_style из /claim.
 * Чистый модуль без ffmpeg и Node: его же читает превью сайта (src/lib/hook-position.ts),
 * поэтому превью и готовый ролик ставят плашку в одно место и переносят строки одинаково.
 */
export const FRAME_W = 1080;
export const FRAME_H = 1920;
export const TEXT_POSITIONS = ["top", "center", "bottom"];
export const DEFAULT_TEXT_POSITION = "center";
/** Центр плашки «Сверху» в долях высоты (как HOOK_TOP_CENTER_RATIO). */
export const POSITION_TOP_CENTER = 0.22;
/** Низ плашки «Снизу» в долях высоты: выше подписи и нижней панели Instagram (SAFE_BOTTOM). */
export const POSITION_BOTTOM_EDGE = IG_REELS_SAFE_BOTTOM_Y / IG_FRAME_HEIGHT;
/** Отступ плашки от края кадра при выравнивании влево/вправо, доля ширины (px-[8%] в превью). */
export const PLATE_SIDE_RATIO = 0.08;
export const PLATE_FONT_SIZE = 64;
export const PLATE_PADDING = 24;
export const PLATE_LINE_HEIGHT = 1.3;
export const PLATE_WRAP_CHARS = 22;
export const PLATE_ALPHA = { none: 0, semi: 0.6, solid: 1, dark: 0.72 };

const BACKGROUNDS = ["none", "semi", "solid", "dark"];
const ALIGNS = ["left", "center", "right"];

/** Разбор text_style: неверное отбрасываем. null - своего выбора нет (прежнее поведение воркера). */
export function parseHookStyle(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out = {};
  if (BACKGROUNDS.includes(raw.background)) out.background = raw.background;
  if (ALIGNS.includes(raw.align)) out.align = raw.align;
  if (TEXT_POSITIONS.includes(raw.position)) out.position = raw.position;
  return Object.keys(out).length ? out : null;
}

/** Центр плашки высотой plateHeight (с отступами) в пикселях кадра 1080x1920. */
export function plateCenterY(position, plateHeight) {
  if (position === "top") return Math.max(Math.round(FRAME_H * POSITION_TOP_CENTER), IG_REELS_SAFE_TOP + Math.ceil(plateHeight / 2));
  if (position === "bottom") return Math.round(FRAME_H * POSITION_BOTTOM_EDGE - plateHeight / 2);
  return Math.round(FRAME_H / 2);
}

/** Верх плашки в долях кадра (для превью и тестов). */
export function plateTopRatio(position, plateHeight) {
  return (plateCenterY(position, plateHeight) - plateHeight / 2) / FRAME_H;
}

/** x первой буквы строки (выражение ffmpeg drawtext) для выравнивания плашки. */
export function plateTextX(align, padding = PLATE_PADDING) {
  const side = Math.round(FRAME_W * PLATE_SIDE_RATIO) + padding;
  if (align === "left") return String(side);
  if (align === "right") return `w-${side}-text_w`;
  return "(w-text_w)/2";
}

/** Стиль drawtext как в превью: тёмная или светлая плашка нужной плотности, контрастный текст. */
export function plateDrawStyle(background = "solid") {
  const bg = BACKGROUNDS.includes(background) ? background : "solid";
  if (bg === "dark") {
    return {
      name: "plate-dark",
      text: 255,
      box: 0,
      boxAlpha: PLATE_ALPHA.dark,
      border: 0,
      borderAlpha: 0.85,
      borderw: 0,
    };
  }
  return {
    name: `plate-${bg}`,
    text: 0x11,
    box: 255,
    boxAlpha: PLATE_ALPHA[bg],
    border: 255,
    borderAlpha: 1,
    borderw: bg === "solid" ? 0 : 3,
  };
}

/** Перенос по словам (как wrapHook в overlay.mjs): та же раскладка строк, что в готовом ролике. */
export function wrapPlateLines(text, maxChars = PLATE_WRAP_CHARS) {
  const words = String(text ?? "").replaceAll("\n", " ").trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  const push = (word) => {
    if (!line) { line = word; return; }
    if (`${line} ${word}`.length <= maxChars) { line = `${line} ${word}`; return; }
    lines.push(line);
    line = word;
  };
  for (const word of words) {
    if (word.length <= maxChars) { push(word); continue; }
    for (let i = 0; i < word.length; i += maxChars) push(word.slice(i, i + maxChars));
  }
  if (line) lines.push(line);
  return lines;
}
