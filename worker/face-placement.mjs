import {
  FRAME_HEIGHT, FRAME_WIDTH, HOOK_BOX_PADDING, HOOK_FONT_SIZE, HOOK_TOP_CENTER_RATIO, HOOK_WRAP_CHARS,
  hookLayout, hookLineHeight, hookLines,
} from "./overlay.mjs";
import { plateCenterY } from "./hook-position.mjs";
import { IG_REELS_SAFE_TOP, IG_REELS_SAFE_BOTTOM_Y } from "./ig-content-sizes.mjs";

/**
 * Где поставить хук обычного ролика, чтобы он не закрывал лицо. Чистая функция без ffmpeg:
 * на вход — лица по кадрам (face-detect.mjs), на выход — центр блока в пикселях, кегль и строки.
 *
 * Порядок: обычное место (center или top из REELS_HOOK_POSITION) → верхняя зона → нижняя зона →
 * середина → самый большой свободный промежуток между лицом и краями безопасной зоны.
 * Если не влезает нигде, кегль уменьшается (64 → 56 → 48), строки переносятся заново.
 * Если без пересечения нельзя, берётся вариант с наименьшим пересечением.
 * Лиц нет или детектор не сработал — прежнее место и кегль.
 */

/** Верх безопасной зоны Instagram Reels: выше — ник, «Подписаться», верхняя панель. */
export const SAFE_TOP = IG_REELS_SAFE_TOP;
/**
 * Низ безопасной зоны: ниже — подпись, музыка и нижняя панель (около 20% высоты снизу).
 * Водяной знак демо стоит ещё ниже (11% от низа), поэтому хук его не задевает.
 */
export const SAFE_BOTTOM = IG_REELS_SAFE_BOTTOM_Y;
/** Шаг перебора положения, когда без пересечения с лицом не получается. */
export const SCAN_STEP = 8;
/** Кегли по порядку: сначала обычный, потом меньше. */
export const FONT_STEPS = [HOOK_FONT_SIZE, 56, 48];
/** Лица мельче этого (в пикселях кадра 1080×1920) не учитываем — это фон, а не герой ролика. */
export const MIN_FACE_SIZE = 60;
/** Средняя ширина знака Noto Sans Bold в долях кегля (кириллица чуть шире латиницы). */
export const CHAR_WIDTH_RATIO = 0.62;

/** Знаков в строке для кегля: та же ширина строки, что у 22 знаков при 64. */
export function wrapCharsFor(fontsize) {
  return Math.max(HOOK_WRAP_CHARS, Math.floor((HOOK_WRAP_CHARS * HOOK_FONT_SIZE) / fontsize));
}

/** Лицо с запасом: сверху волосы и лоб, снизу подбородок, по бокам уши. */
export function padFace(face) {
  const top = face.h * 0.25;
  const bottom = face.h * 0.05;
  const side = face.w * 0.1;
  const x = Math.max(0, face.x - side);
  const y = Math.max(0, face.y - top);
  return {
    x, y,
    w: Math.min(FRAME_WIDTH, face.x + face.w + side) - x,
    h: Math.min(FRAME_HEIGHT, face.y + face.h + bottom) - y,
  };
}

/** Прямоугольник хука (с подложкой) в кадре для центра centerY. */
export function textRect({ lines, fontsize, centerY, metrics = null }) {
  const { blockHeight } = hookLayout(lines.length ? lines : [""], metrics, fontsize, hookLineHeight(fontsize), centerY);
  const h = blockHeight + HOOK_BOX_PADDING * 2;
  const longest = Math.max(1, ...lines.map((line) => [...line].length));
  const w = Math.min(FRAME_WIDTH, Math.round(longest * fontsize * CHAR_WIDTH_RATIO) + HOOK_BOX_PADDING * 2);
  return { x: Math.round((FRAME_WIDTH - w) / 2), y: Math.round(centerY - h / 2), w, h };
}

function overlapArea(a, b) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

/** Средняя по кадрам площадь пересечения текста с лицами (пиксели кадра). */
export function overlapCost(rect, frames) {
  if (!frames.length) return 0;
  let total = 0;
  for (const faces of frames) for (const face of faces) total += overlapArea(rect, face);
  return total / frames.length;
}

/** Только заметные лица, с запасом. */
export function relevantFaces(detection) {
  if (!detection?.faces?.length) return [];
  return detection.faces.map((faces) =>
    (faces ?? []).filter((f) => f && f.w >= MIN_FACE_SIZE && f.h >= MIN_FACE_SIZE).map(padFace));
}

/**
 * Свободные по вертикали промежутки в безопасной зоне для полосы x..x+w:
 * объединяем лица всех кадров, которые пересекают эту полосу по горизонтали.
 */
export function freeGaps(frames, band) {
  const busy = frames.flat()
    .filter((f) => f.x < band.x + band.w && f.x + f.w > band.x)
    .map((f) => [Math.max(SAFE_TOP, f.y), Math.min(SAFE_BOTTOM, f.y + f.h)])
    .filter(([a, b]) => b > a)
    .sort((a, b) => a[0] - b[0]);
  const gaps = [];
  let cursor = SAFE_TOP;
  for (const [a, b] of busy) {
    if (a > cursor) gaps.push([cursor, a]);
    cursor = Math.max(cursor, b);
  }
  if (cursor < SAFE_BOTTOM) gaps.push([cursor, SAFE_BOTTOM]);
  return gaps;
}

function clampCenter(centerY, h) {
  // Целые пиксели: блок не вылезает за зону даже после округления центра.
  const min = SAFE_TOP + Math.ceil(h / 2);
  const max = SAFE_BOTTOM - Math.ceil(h / 2);
  if (min > max) return FRAME_HEIGHT / 2;
  return Math.round(Math.min(max, Math.max(min, centerY)));
}

/** Центры-кандидаты для блока высотой h: обычное место, верх, низ, середина. */
export function zoneCenters(h, preferred = "center") {
  const top = clampCenter(FRAME_HEIGHT * HOOK_TOP_CENTER_RATIO, h);
  const center = clampCenter(FRAME_HEIGHT / 2, h);
  const bottom = clampCenter(SAFE_BOTTOM - h / 2, h);
  const zones = [
    { zone: preferred === "top" ? "top" : "center", centerY: preferred === "top" ? top : center },
    { zone: "top", centerY: top },
    { zone: "bottom", centerY: bottom },
    { zone: "center", centerY: center },
  ];
  const seen = new Set();
  return zones.filter((z) => (seen.has(z.zone) ? false : (seen.add(z.zone), true)));
}

/**
 * Итог: { position, fontsize, lines, zone, cost, faces }.
 * position — "center"/"top" (как раньше, если лицу не мешает обычное место) или центр блока в пикселях.
 */
export function chooseHookPlacement({ hook, detection, preferred = "center", metrics = null }) {
  const fallback = {
    position: preferred,
    fontsize: HOOK_FONT_SIZE,
    lines: hookLines(hook, HOOK_WRAP_CHARS),
    zone: "default",
    cost: 0,
    faces: 0,
  };
  const frames = relevantFaces(detection);
  const faceCount = frames.reduce((n, list) => n + list.length, 0);
  if (!faceCount) return fallback;

  let best = null;
  for (const fontsize of FONT_STEPS) {
    const lines = hookLines(hook, wrapCharsFor(fontsize));
    const probe = textRect({ lines, fontsize, centerY: FRAME_HEIGHT / 2, metrics });
    const candidates = zoneCenters(probe.h, preferred);
    for (const [a, b] of freeGaps(frames, probe)) {
      if (b - a >= probe.h) candidates.push({ zone: "gap", centerY: Math.round((a + b) / 2) });
    }
    for (const candidate of candidates) {
      const rect = textRect({ lines, fontsize, centerY: candidate.centerY, metrics });
      const cost = overlapCost(rect, frames);
      const option = { ...candidate, fontsize, lines, cost };
      if (cost === 0) return finish(option, preferred, faceCount);
    }
  }
  // Без пересечения не вышло ни при каком кегле: перебираем положение по безопасной зоне
  // и берём то, где лицо закрыто меньше всего (при равенстве — крупнее кегль, ближе к краю зоны).
  for (const fontsize of FONT_STEPS) {
    const lines = hookLines(hook, wrapCharsFor(fontsize));
    const h = textRect({ lines, fontsize, centerY: FRAME_HEIGHT / 2, metrics }).h;
    const min = clampCenter(0, h);
    const max = clampCenter(FRAME_HEIGHT, h);
    for (let centerY = min; centerY <= max + 0.5; centerY += SCAN_STEP) {
      const rect = textRect({ lines, fontsize, centerY, metrics });
      const cost = overlapCost(rect, frames);
      if (!best || cost < best.cost) best = { zone: "scan", centerY, fontsize, lines, cost };
    }
  }
  return finish(best, preferred, faceCount);
}

function finish(option, preferred, faceCount) {
  const centerY = Math.round(option.centerY);
  // Обычное место и обычный кегль — отдаём прежнее значение, чтобы фильтр не менялся.
  const standard = option.fontsize === HOOK_FONT_SIZE
    && ((preferred === "top" && option.zone === "top") || (preferred !== "top" && option.zone === "center"))
    && centerY === Math.round(preferred === "top" ? FRAME_HEIGHT * HOOK_TOP_CENTER_RATIO : FRAME_HEIGHT / 2);
  return {
    position: standard ? preferred : centerY,
    fontsize: option.fontsize,
    lines: option.lines,
    zone: option.zone,
    cost: Math.round(option.cost),
    faces: faceCount,
  };
}

/**
 * Позиция, выбранная человеком в превью («Сверху / По центру / Снизу»): ставим плашку ровно туда,
 * без обхода лиц и смены кегля, иначе готовый ролик разойдётся с превью.
 * Итог в том же виде, что у chooseHookPlacement; position - центр блока в пикселях.
 */
export function fixedHookPlacement({ hook, position = "center", metrics = null }) {
  const lines = hookLines(hook, HOOK_WRAP_CHARS);
  const { blockHeight } = hookLayout(lines.length ? lines : [""], metrics, HOOK_FONT_SIZE, hookLineHeight(HOOK_FONT_SIZE), FRAME_HEIGHT / 2);
  const plateHeight = blockHeight + HOOK_BOX_PADDING * 2;
  return {
    position: plateCenterY(position, plateHeight),
    fontsize: HOOK_FONT_SIZE,
    lines,
    zone: "fixed-" + position,
    cost: 0,
    faces: 0,
  };
}
