/**
 * Раскладка сценарного текста на кадре 1080×1920.
 * Превью в кабинете и ffmpeg-рендер берут цифры отсюда, чтобы вид совпадал.
 *
 * Переключение вариантов одной константой SCENARIO_OVERLAY_ALIGN:
 *   "left"  (B, по умолчанию) - блок в левой части кадра, строки по левому краю колонки;
 *   "right" (A)              - блок в той же колонке, строки по правому краю.
 */

export const FRAME_WIDTH = 1080;
export const FRAME_HEIGHT = 1920;

/** B: "left" (по умолчанию), A: "right". Меняй только это, чтобы переключить раскладку. */
export const SCENARIO_OVERLAY_ALIGN = "left";

/** Внутренний отступ белой плашки, как раньше у HOOK_BOX_PADDING. */
export const SCENARIO_BOX_PADDING = 24;

/** Межстрочный шаг в долях кегля. Было 1.3. */
export const SCENARIO_LINE_HEIGHT_RATIO = 1.15;

/** Зазор между плашками-абзацами в пикселях кадра. Было 28. */
export const SCENARIO_BLOCK_GAP = 14;

/** Сдвиг стопки вниз от вертикального центра, в долях высоты кадра. Было 0. */
export const SCENARIO_STACK_Y_SHIFT_RATIO = 0.05;

/** Левый край колонки текста (доля ширины кадра). */
export const SCENARIO_COL_LEFT_RATIO = 0.06;

/** Правый край колонки текста (доля ширины кадра). */
export const SCENARIO_COL_RIGHT_RATIO = 0.64;

/** Верхний и нижний запас, чтобы стопка не упиралась в край кадра. */
export const SCENARIO_EDGE_MARGIN = 80;

export function scenarioLineHeight(fontsize) {
  return Math.round(fontsize * SCENARIO_LINE_HEIGHT_RATIO);
}

export function scenarioColumn() {
  return {
    left: Math.round(FRAME_WIDTH * SCENARIO_COL_LEFT_RATIO),
    right: Math.round(FRAME_WIDTH * SCENARIO_COL_RIGHT_RATIO),
  };
}

/**
 * Сколько знаков в строке, чтобы текст уместился в колонку.
 * Ширина глифа взята как 0.55 кегля - типично для Noto Sans Bold с кириллицей.
 */
export function scenarioWrapChars(fontsize, boxPadding = SCENARIO_BOX_PADDING) {
  const { left, right } = scenarioColumn();
  const textWidth = Math.max(1, right - left - boxPadding * 2);
  const charWidth = fontsize * 0.55;
  return Math.max(8, Math.floor(textWidth / charWidth));
}

/**
 * Верх стопки плашек высотой total: чуть ниже центра, с запасом от краёв.
 */
export function scenarioStackTop(total) {
  const shift = Math.round(FRAME_HEIGHT * SCENARIO_STACK_Y_SHIFT_RATIO);
  const centered = Math.round((FRAME_HEIGHT - total) / 2);
  const top = centered + shift;
  const maxTop = FRAME_HEIGHT - total - SCENARIO_EDGE_MARGIN;
  const minTop = SCENARIO_EDGE_MARGIN;
  return Math.min(Math.max(top, minTop), Math.max(minTop, maxTop));
}

/**
 * Выражение ffmpeg 5.1 для x текста (без text_align):
 * right - правые края строк и плашки совпадают на правом крае колонки;
 * left  - левые края совпадают на левом крае колонки.
 * Учитываем boxborderw: визуальный край плашки = край текста ± padding.
 */
export function scenarioTextXExpr(align = SCENARIO_OVERLAY_ALIGN, boxPadding = SCENARIO_BOX_PADDING) {
  const { left, right } = scenarioColumn();
  if (align === "left") return String(left + boxPadding);
  return `${right - boxPadding}-text_w`;
}

/**
 * Оценка ширины плашки по самой длинной строке (для превью без метрик шрифта).
 */
export function estimateScenarioPlateWidth(lines, fontsize, boxPadding = SCENARIO_BOX_PADDING) {
  const { left, right } = scenarioColumn();
  const maxChars = Math.max(1, ...lines.map((line) => [...String(line)].length));
  const textW = Math.ceil(maxChars * fontsize * 0.55);
  const width = textW + boxPadding * 2;
  return Math.min(right - left, Math.max(boxPadding * 2 + fontsize, width));
}

export function scenarioPlateX(width, align = SCENARIO_OVERLAY_ALIGN) {
  const { left, right } = scenarioColumn();
  return align === "left" ? left : right - width;
}

/**
 * Высота текста без метрик шрифта - та же оценка, что hookLayout без metrics:
 * height глифа 1.2 кегля, ascent 0.95 кегля.
 */
export function estimateScenarioTextHeight(lineCount, fontsize) {
  const extentHeight = Math.round(fontsize * 1.2);
  const lineHeight = scenarioLineHeight(fontsize);
  const lineSpacing = Math.max(0, lineHeight - extentHeight);
  const pitch = extentHeight + lineSpacing;
  const count = Math.max(1, lineCount);
  return extentHeight + (count - 1) * pitch;
}

export function estimateScenarioPlateHeight(lineCount, fontsize, boxPadding = SCENARIO_BOX_PADDING) {
  return estimateScenarioTextHeight(lineCount, fontsize) + boxPadding * 2;
}

function hardBreak(word, maxChars) {
  const parts = [];
  for (let i = 0; i < word.length; i += maxChars) parts.push(word.slice(i, i + maxChars));
  return parts;
}

/** Перенос по словам, как wrapHook в overlay.mjs, без замены тире. */
export function wrapText(text, maxChars) {
  const words = String(text).replaceAll("\n", " ").trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  const pushWord = (word) => {
    if (!line) {
      line = word;
      return;
    }
    if (`${line} ${word}`.length <= maxChars) {
      line = `${line} ${word}`;
      return;
    }
    lines.push(line);
    line = word;
  };
  for (const word of words) {
    if (word.length <= maxChars) {
      pushWord(word);
      continue;
    }
    for (const piece of hardBreak(word, maxChars)) pushWord(piece);
  }
  if (line) lines.push(line);
  return lines.join("\n");
}

/**
 * Раскладка плашек для превью (без метрик шрифта).
 * Те же кегли, перенос, зазоры и колонка, что у воркера без metrics.
 */
export function layoutScenarioPreview(paragraphs, options = {}) {
  const align = options.align ?? SCENARIO_OVERLAY_ALIGN;
  const fontSizes = options.fontSizes ?? [44, 40, 36];
  const maxLines = options.maxLines ?? 7;
  const maxHeight = options.maxHeight ?? Math.round(FRAME_HEIGHT * 0.75);
  let best = null;
  for (const fontsize of fontSizes) {
    const maxChars = scenarioWrapChars(fontsize);
    const blocks = paragraphs.map((p) => {
      let lines = wrapText(p, maxChars).split("\n").filter(Boolean);
      if (lines.length > maxLines) {
        const kept = lines.slice(0, maxLines);
        kept[kept.length - 1] = `${kept[kept.length - 1].slice(0, Math.max(1, maxChars - 1))}…`;
        return kept;
      }
      return lines;
    });
    const heights = blocks.map((lines) => estimateScenarioPlateHeight(lines.length, fontsize));
    const total = heights.reduce((a, b) => a + b, 0) + SCENARIO_BLOCK_GAP * Math.max(0, blocks.length - 1);
    let top = scenarioStackTop(total);
    const laid = blocks.map((lines, i) => {
      const h = heights[i];
      const w = estimateScenarioPlateWidth(lines, fontsize);
      const x = scenarioPlateX(w, align);
      const y = top;
      const center = Math.round(top + h / 2);
      top += h + SCENARIO_BLOCK_GAP;
      return { lines, x, y, w, h, center };
    });
    best = { fontsize, align, blocks: laid, total };
    if (total <= maxHeight) break;
  }
  return best;
}
