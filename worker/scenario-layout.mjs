/**
 * Раскладка сценарного текста на кадре 1080×1920.
 * Превью в кабинете и ffmpeg-рендер берут цифры отсюда, чтобы вид совпадал.
 *
 * Переключение вариантов одной константой SCENARIO_OVERLAY_ALIGN:
 *   "left"  (B, по умолчанию) - блок в левой части кадра, строки по левому краю колонки;
 *   "right" (A)              - блок в той же колонке, строки по правому краю.
 */

import {
  IG_REELS_SAFE_TOP,
  IG_REELS_SAFE_BOTTOM,
  IG_REELS_SAFE_RIGHT,
} from "./ig-content-sizes.mjs";

export const FRAME_WIDTH = 1080;
export const FRAME_HEIGHT = 1920;

/** B: "left" (по умолчанию), A: "right". Меняй только это, чтобы переключить раскладку. */
export const SCENARIO_OVERLAY_ALIGN = "left";

/** Внутренний отступ белой плашки, как раньше у HOOK_BOX_PADDING. */
export const SCENARIO_BOX_PADDING = 24;

/** Межстрочный шаг в долях кегля. Было 1.3. */
export const SCENARIO_LINE_HEIGHT_RATIO = 1.15;

/** Зазор между плашками-абзацами в пикселях кадра. Было 28, потом 14 - плашки сливались; теперь 40. */
export const SCENARIO_BLOCK_GAP = 40;

/** Сдвиг стопки вниз от вертикального центра, в долях высоты кадра. Было 0. */
export const SCENARIO_STACK_Y_SHIFT_RATIO = 0.05;

/** Левый край колонки текста (доля ширины кадра). */
export const SCENARIO_COL_LEFT_RATIO = 0.06;

/** Правый край колонки текста (доля ширины кадра). */
export const SCENARIO_COL_RIGHT_RATIO = 0.64;

/** Верхний и нижний запас, чтобы стопка не упиралась в край кадра. Оставлено для совместимости. */
export const SCENARIO_EDGE_MARGIN = 80;

/**
 * Безопасная зона Reels: сверху свободно 250 px, снизу 420 px (интерфейс Instagram).
 * Стопка сценарного текста не выходит за эти границы.
 */
export const SCENARIO_SAFE_TOP = IG_REELS_SAFE_TOP;
export const SCENARIO_SAFE_BOTTOM = IG_REELS_SAFE_BOTTOM;
/** Сколько высоты кадра доступно стопке внутри безопасной зоны. */
export const SCENARIO_SAFE_ROOM = FRAME_HEIGHT - SCENARIO_SAFE_TOP - SCENARIO_SAFE_BOTTOM;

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
  const maxTop = FRAME_HEIGHT - SCENARIO_SAFE_BOTTOM - total;
  const minTop = SCENARIO_SAFE_TOP;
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
  if (align === "center") return "(w-text_w)/2";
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
 * Подбор кегля и перенос сценарного текста по реальной ширине (1.305).
 * Раньше строки резались по числу знаков (0.55 кегля на знак): широкие буквы, кавычки «» и заглавные
 * выходили за плашку, а лишние строки обрезались многоточием. Теперь:
 *  - перенос только по словам, ширина строки меряется (метрики шрифта у воркера, оценка 0.6 кегля в превью);
 *  - кегль уменьшается, пока каждое слово и вся стопка не уместятся в колонку и по высоте;
 *  - слово режется по буквам только если не влезает даже при самом мелком кегле (очень длинное слово).
 */
export const SCENARIO_FIT_FONT_SIZES = [44, 40, 36, 33, 30, 28];
export const SCENARIO_ESTIMATE_CHAR_RATIO = 0.6;

/** Ширина текста под строки внутри плашки: колонка минус внутренние отступы. */
export function scenarioTextWidthLimit(boxPadding = SCENARIO_BOX_PADDING) {
  const { left, right } = scenarioColumn();
  return Math.max(1, right - left - boxPadding * 2);
}

/** Оценка ширины строки без метрик: 0.6 кегля на знак (с запасом для жирной кириллицы и «»). */
export function estimateTextWidth(text, fontsize) {
  return Math.ceil([...String(text)].length * fontsize * SCENARIO_ESTIMATE_CHAR_RATIO);
}

/**
 * Самая широкая строка, которой можно выйти за колонку: одно длинное слово на своей строке может
 * расширить плашку до симметричного отступа от правого края кадра, но не дальше.
 */
export function scenarioHardWidthLimit(boxPadding = SCENARIO_BOX_PADDING) {
  const { left } = scenarioColumn();
  return Math.max(1, FRAME_WIDTH - left * 2 - boxPadding * 2);
}

/**
 * Перенос по словам по ширине maxWidth. Слово шире maxWidth стоит на своей строке, если влезает в hardWidth;
 * шире hardWidth - overflow (такое слово режем по буквам, а подбор кегля сначала пробует кегль меньше).
 */
export function wrapByWidth(text, maxWidth, measure, hardWidth = maxWidth) {
  const words = String(text).replaceAll("\n", " ").trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  let overflow = false;
  const pieces = (word) => {
    if (measure(word) <= hardWidth) return [word];
    overflow = true;
    const out = [];
    let cur = "";
    for (const ch of word) {
      if (cur && measure(cur + ch) > hardWidth) {
        out.push(cur);
        cur = ch;
      } else cur += ch;
    }
    if (cur) out.push(cur);
    return out;
  };
  for (const word of words) {
    for (const piece of pieces(word)) {
      const next = line ? `${line} ${piece}` : piece;
      if (!line || measure(next) <= maxWidth) line = next;
      else {
        lines.push(line);
        line = piece;
      }
    }
  }
  if (line) lines.push(line);
  return { lines, overflow };
}

/**
 * Общий подбор для превью и воркера: первый кегль, при котором слова не режутся, в абзаце не больше
 * maxLines строк и стопка не выше maxHeight. Не нашли - самый мелкий кегль, все строки, пока стопка
 * влезает в кадр; многоточие только если текст не влезает в кадр совсем.
 */
export function fitScenarioParagraphs(paragraphs, { measure, plateHeight, fontSizes = SCENARIO_FIT_FONT_SIZES, maxLines = 7, maxHeight = Math.round(FRAME_HEIGHT * 0.75), boxPadding = SCENARIO_BOX_PADDING } = {}) {
  maxHeight = Math.min(maxHeight, SCENARIO_SAFE_ROOM);
  const limit = scenarioTextWidthLimit(boxPadding);
  const hard = scenarioHardWidthLimit(boxPadding);
  const frameRoom = SCENARIO_SAFE_ROOM;
  const stack = (blocks, fontsize) => {
    const heights = blocks.map((lines) => plateHeight(lines, fontsize));
    const total = heights.reduce((a, b) => a + b, 0) + SCENARIO_BLOCK_GAP * Math.max(0, blocks.length - 1);
    return { heights, total };
  };
  let last = null;
  for (const fontsize of fontSizes) {
    const m = (t) => measure(t, fontsize);
    const wrapped = paragraphs.map((p) => wrapByWidth(p, limit, m, hard));
    const blocks = wrapped.map((w) => w.lines);
    const { heights, total } = stack(blocks, fontsize);
    last = { fontsize, blocks, heights, total, measure: m };
    const ok = wrapped.every((w) => !w.overflow) && blocks.every((b) => b.length <= maxLines) && total <= maxHeight;
    if (ok) return last;
  }
  if (last.total <= frameRoom) return last;
  // Текст не влезает в кадр даже мелким кеглем: срезаем хвост длинных абзацев по строкам, с многоточием.
  const blocks = last.blocks.map((lines) => lines.slice());
  for (let guard = 0; guard < 200 && stack(blocks, last.fontsize).total > frameRoom; guard += 1) {
    const longest = blocks.reduce((best, b, i) => (b.length > blocks[best].length ? i : best), 0);
    if (blocks[longest].length <= 1) break;
    blocks[longest].pop();
    const tail = blocks[longest].length - 1;
    let lineText = `${blocks[longest][tail]}…`;
    while (lineText.length > 1 && last.measure(lineText) > hard) lineText = `${lineText.slice(0, -2)}…`;
    blocks[longest][tail] = lineText;
  }
  const { heights, total } = stack(blocks, last.fontsize);
  return { ...last, blocks, heights, total };
}

/**
 * Раскладка плашек для превью (без метрик шрифта).
 * Те же кегли, перенос, зазоры и колонка, что у воркера без metrics.
 */
export function layoutScenarioPreview(paragraphs, options = {}) {
  const align = options.align ?? SCENARIO_OVERLAY_ALIGN;
  const fit = fitScenarioParagraphs(paragraphs, {
    measure: estimateTextWidth,
    plateHeight: (lines, fontsize) => estimateScenarioPlateHeight(lines.length, fontsize),
    fontSizes: options.fontSizes,
    maxLines: options.maxLines,
    maxHeight: options.maxHeight,
  });
  if (!fit) return null;
  const { left, right } = scenarioColumn();
  let top = scenarioStackTop(fit.total);
  const laid = fit.blocks.map((lines, i) => {
    const h = fit.heights[i];
    const textW = Math.max(fit.fontsize, ...lines.map((line) => estimateTextWidth(line, fit.fontsize)));
    const w = Math.min(FRAME_WIDTH - left * 2, textW + SCENARIO_BOX_PADDING * 2);
    const x = scenarioPlateX(w, align);
    const y = top;
    const center = Math.round(top + h / 2);
    top += h + SCENARIO_BLOCK_GAP;
    return { lines, x, y, w, h, center };
  });
  return { fontsize: fit.fontsize, align, blocks: laid, total: fit.total };
}
