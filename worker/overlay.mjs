import { IG_REELS_SAFE_BOTTOM } from "./ig-content-sizes.mjs";
import { access } from "node:fs/promises";
import { constants as fsConstants } from "node:fs";
import { textExtent, textWidth } from "./font-metrics.mjs";
import { BASE_STYLES, drawtextColors } from "./contrast.mjs";
import { sanitizeDashes } from "./sanitize-dashes.mjs";
import { CLEAN_METADATA_ARGS } from "./clean-metadata.mjs";
import {
  SCENARIO_OVERLAY_ALIGN,
  SCENARIO_BOX_PADDING,
  SCENARIO_BLOCK_GAP,
  SCENARIO_LINE_HEIGHT_RATIO,
  scenarioLineHeight,
  scenarioWrapChars as scenarioColumnWrapChars,
  scenarioStackTop,
  scenarioTextXExpr,
  estimateTextWidth,
  fitScenarioParagraphs,
} from "./scenario-layout.mjs";

export {
  SCENARIO_OVERLAY_ALIGN,
  SCENARIO_BOX_PADDING,
  SCENARIO_BLOCK_GAP,
  SCENARIO_LINE_HEIGHT_RATIO,
  scenarioLineHeight,
  scenarioStackTop,
  scenarioTextXExpr,
};

/** Раскладка текста на ролике: хук по центру на весь хронометраж, демо-знак снизу. */

export const FRAME_WIDTH = 1080;
export const FRAME_HEIGHT = 1920;
/** Число знаков в строке хука: крупный кегль на 1080px с полями по бокам. */
export const HOOK_WRAP_CHARS = 22;
/**
 * Нижний край блока водяного знака — 11% высоты кадра от низа.
 * У Instagram в этой зоне подпись, музыка и нижняя панель; 8% уже пересекается
 * с ними, 12% чуть выше безопасной зоны. 11% — компромисс.
 */
export const WATERMARK_BOTTOM_RATIO = (IG_REELS_SAFE_BOTTOM + 14) / FRAME_HEIGHT;
export const HOOK_FONT_SIZE = 64;
export const WATERMARK_FONT_SIZE = 32;
export const DEMO_WATERMARK = {
  ru: "xReels · демо",
  en: "xReels · demo",
};

/**
 * Где стоит хук. center — середина кадра (сейчас по умолчанию). top — верхняя треть над лицом,
 * как в референсах: центр блока на HOOK_TOP_CENTER_RATIO высоты (ниже верхней панели Instagram).
 */
export const HOOK_POSITIONS = ["center", "top"];
export const HOOK_TOP_CENTER_RATIO = 0.22;
export const WATERMARK_BOX_PADDING = 14;

/**
 * Центр блока хука в долях высоты. position — "center", "top" или число: центр блока в пикселях
 * кадра 1080×1920 (так его выбирает раскладка вокруг лица, face-placement.mjs).
 */
export function hookCenterRatio(position = "center") {
  if (typeof position === "number" && Number.isFinite(position)) return position / FRAME_HEIGHT;
  return position === "top" ? HOOK_TOP_CENTER_RATIO : 0.5;
}

/** Межстрочный шаг для кегля: 1.3 кегля, как у основного HOOK_LINE_HEIGHT. */
export function hookLineHeight(fontsize = HOOK_FONT_SIZE) {
  return Math.round(fontsize * 1.3);
}

export const FONT_CANDIDATES = [
  "/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf",
  "/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf",
];

export function hookFor(sequence) {
  const hooks = [
    "Сохрани, чтобы не потерять",
    "Вот что обычно упускают",
    "Покажу на простом примере",
    "Это меняет всё",
    "Проверь себя прямо сейчас",
  ];
  return hooks[(sequence - 1) % hooks.length];
}

export function demoWatermark(lang) {
  return lang === "en" ? DEMO_WATERMARK.en : DEMO_WATERMARK.ru;
}

/** Путь для filtergraph ffmpeg: экранируем `\`, `:` и `'`. */
export function escapeFilterPath(value) {
  return String(value).replaceAll("\\", "\\\\").replaceAll(":", "\\:").replaceAll("'", "\\'");
}

function hardBreak(word, maxChars) {
  const parts = [];
  for (let i = 0; i < word.length; i += maxChars) parts.push(word.slice(i, i + maxChars));
  return parts;
}

/** Перенос хука по словам, длинные слова режем принудительно. */
export function wrapHook(text, maxChars = HOOK_WRAP_CHARS) {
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
 * Межстрочный шаг хука в пикселях. Фиксированный, а не text_h каждой строки:
 * иначе строки без выносных элементов («ааа») и с ними («Ду») встают на разную высоту.
 */
export const HOOK_LINE_HEIGHT = Math.round(HOOK_FONT_SIZE * 1.3);
export const HOOK_BOX_PADDING = 24;
export const MAX_HOOK_LINES = 8;

/** Строки хука после переноса: каждую рисуем отдельным drawtext, чтобы центрировать без text_align. */
export function hookLines(text, maxChars = HOOK_WRAP_CHARS) {
  const lines = wrapHook(sanitizeDashes(text), maxChars).split("\n").filter(Boolean);
  if (lines.length <= MAX_HOOK_LINES) return lines;
  const kept = lines.slice(0, MAX_HOOK_LINES);
  kept[MAX_HOOK_LINES - 1] = `${kept[MAX_HOOK_LINES - 1].slice(0, Math.max(1, maxChars - 1))}…`;
  return kept;
}

/**
 * «Сценарные ролики»: длинный хук-история (150-220 знаков) на белой плашке, чёрный жирный текст,
 * в левой колонке кадра (см. scenario-layout.mjs). Кегль 46, если строк больше восьми - 42.
 * Лица и анализ фона не учитываем: плашка непрозрачная.
 */
export const SCENARIO_FONT_SIZES = [46, 42];
export const SCENARIO_MAX_LINES = 8;
// Белая обводка букв (1.305): текст читается на любом фоне, даже там, где плашка тоньше строки.
export const SCENARIO_STROKE = 3;
export const SCENARIO_STYLE = { name: "scenario", text: 0x11, box: 255, boxAlpha: 1, border: 255, borderAlpha: 1, borderw: SCENARIO_STROKE };

/** Ширина строки: по метрикам шрифта, если есть, иначе оценка 0.6 кегля на знак. */
export function scenarioMeasure(metrics) {
  return (text, fontsize) => textWidth(metrics, text, fontsize) ?? estimateTextWidth(text, fontsize);
}

export function scenarioWrapChars(fontsize) {
  return scenarioColumnWrapChars(fontsize, SCENARIO_BOX_PADDING);
}

export function scenarioPlacement(hook, options = {}) {
  const align = options.align ?? SCENARIO_OVERLAY_ALIGN;
  const measure = scenarioMeasure(options.metrics ?? null);
  const text = sanitizeDashes(String(hook ?? "")).replace(/\s+/g, " ").trim();
  const finish = (lines, fontsize) => {
    const height = hookLayout(lines, null, fontsize, scenarioLineHeight(fontsize)).blockHeight + SCENARIO_BOX_PADDING * 2;
    const center = Math.round(scenarioStackTop(height) + height / 2);
    return { lines, position: center, fontsize, zone: "scenario", cost: 0, faces: 0, align };
  };
  const fit = fitScenarioParagraphs([text], {
    measure,
    plateHeight: (lines, fontsize) => hookLayout(lines, null, fontsize, scenarioLineHeight(fontsize)).blockHeight + SCENARIO_BOX_PADDING * 2,
    fontSizes: [...SCENARIO_FONT_SIZES, 38, 34, 30],
    maxLines: SCENARIO_MAX_LINES,
  });
  return finish(fit.blocks[0] ?? [text], fit.fontsize);
}

export function isScenarioAsset(asset) {
  return asset?.hook_style === "scenario";
}

/**
 * Сценарий по образцам (1.168): 3 абзаца - 3 отдельные белые плашки друг под другом
 * в левой колонке (scenario-layout.mjs). Кегль 44 → 40 → 36: первый, при котором стопка не выше 75% кадра.
 */
export const SCENARIO_BLOCK_FONT_SIZES = [44, 40, 36];
export const SCENARIO_BLOCK_MAX_HEIGHT = Math.round(FRAME_HEIGHT * 0.75);
export const SCENARIO_BLOCK_MAX_LINES = 7;

export function scenarioParagraphs(asset) {
  const list = Array.isArray(asset?.hook_paragraphs) ? asset.hook_paragraphs : [];
  return list
    .map((p) => sanitizeDashes(String(p ?? "")).replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .slice(0, 3);
}

export function scenarioBlocksPlacement(paragraphs, metrics = null, options = {}) {
  const align = options.align ?? SCENARIO_OVERLAY_ALIGN;
  const fit = fitScenarioParagraphs(paragraphs, {
    measure: scenarioMeasure(metrics),
    plateHeight: (lines, fontsize) => hookLayout(lines, metrics, fontsize, scenarioLineHeight(fontsize)).blockHeight + SCENARIO_BOX_PADDING * 2,
    fontSizes: [...SCENARIO_BLOCK_FONT_SIZES, 33, 30, 28],
    maxLines: SCENARIO_BLOCK_MAX_LINES,
    maxHeight: SCENARIO_BLOCK_MAX_HEIGHT,
  });
  let top = scenarioStackTop(fit.total);
  const centers = fit.heights.map((h) => {
    const center = top + h / 2;
    top += h + SCENARIO_BLOCK_GAP;
    return Math.round(center);
  });
  return { fontsize: fit.fontsize, align, blocks: fit.blocks.map((lines, i) => ({ lines, center: centers[i] })), total: fit.total };
}

/**
 * Фильтр ffmpeg для абзацев-плашек. blocks - [{ textFile, lineFiles, lines, center }]:
 * textFile рисует плашку (текст прозрачный), lineFiles - строки с x из scenarioTextXExpr
 * (ffmpeg 5.1 без text_align).
 */
export function buildScenarioBlocksFilter({ fontFile, blocks, metrics, fontsize, watermarkTextFile, styles = {}, align = SCENARIO_OVERLAY_ALIGN }) {
  const hook = drawtextColors(styles.hook ?? SCENARIO_STYLE);
  const mark = drawtextColors(styles.watermark ?? { ...BASE_STYLES.dark, boxAlpha: 0.4, borderw: 2 });
  const textX = scenarioTextXExpr(align, SCENARIO_BOX_PADDING);
  const parts = [
    `scale=${FRAME_WIDTH}:${FRAME_HEIGHT}:force_original_aspect_ratio=increase`,
    `crop=${FRAME_WIDTH}:${FRAME_HEIGHT}`,
    "setsar=1",
  ];
  for (const block of blocks) {
    const layout = hookLayout(block.lines, metrics, fontsize, scenarioLineHeight(fontsize), block.center);
    parts.push(
      drawtext({
        fontFile, textFile: block.textFile, fontsize, fontcolor: "white@0", lineSpacing: layout.lineSpacing, x: textX, y: layout.boxY,
        box: { color: hook.boxcolor, borderw: SCENARIO_BOX_PADDING },
      }),
      ...block.lineFiles.map((textFile, index) =>
        drawtext({ fontFile, textFile, fontsize, fontcolor: hook.fontcolor, borderw: hook.borderw, bordercolor: hook.bordercolor, x: textX, y: layout.lineY[index] }),
      ),
    );
  }
  if (watermarkTextFile) {
    parts.push(
      drawtext({
        fontFile, textFile: watermarkTextFile, fontsize: WATERMARK_FONT_SIZE, fontcolor: mark.fontcolor, borderw: mark.borderw,
        bordercolor: mark.bordercolor, y: `h-text_h-h*${WATERMARK_BOTTOM_RATIO}`, box: { color: mark.boxcolor, borderw: WATERMARK_BOX_PADDING },
      }),
    );
  }
  return parts.join(",");
}

/**
 * drawtext только из опций ffmpeg 5.1 (Debian 12 в образе воркера).
 * Нельзя: text_align, y_align, boxw/boxh, несколько значений boxborderw — они появились в 6.1+.
 */
function drawtext(options) {
  const {
    fontFile, textFile, fontsize, x = "(w-text_w)/2", y, fontcolor = "white", borderw = 0, bordercolor = "black@0.85", box,
  } = options;
  const parts = [
    `drawtext=fontfile=${escapeFilterPath(fontFile)}`,
    `textfile=${escapeFilterPath(textFile)}`,
    "expansion=none",
    `fontsize=${fontsize}`,
    `fontcolor=${fontcolor}`,
  ];
  if (borderw > 0) parts.push(`borderw=${borderw}`, `bordercolor=${bordercolor}`);
  if (box) parts.push("box=1", `boxcolor=${box.color}`, `boxborderw=${box.borderw}`);
  if (options.lineSpacing !== undefined) parts.push(`line_spacing=${options.lineSpacing}`);
  parts.push(`x=${x}`, `y=${y}`);
  return parts.join(":");
}

/** Верх блока высотой height (число или "text_h") для позиции хука, выражение ffmpeg. */
function blockTop(position, height) {
  if (typeof position === "number" && Number.isFinite(position)) return `${Math.round(position)}-${height}/2`;
  return position === "top" ? `h*${HOOK_TOP_CENTER_RATIO}-${height}/2` : `(h-${height})/2`;
}

/**
 * Регионы кадра 1080×1920 (после scale+crop), где будет текст: по ним меряется яркость фона.
 * Ширина хука заранее неизвестна (зависит от строк), берём центральные 80% — там почти всегда текст.
 */
export function overlayRegions({ lines, metrics, position = "center", watermark = false, fontsize = HOOK_FONT_SIZE }) {
  const count = Math.max(1, lines?.length ?? 1);
  const { blockHeight } = hookLayout(lines?.length ? lines : [""], metrics, fontsize, hookLineHeight(fontsize), position);
  const centerY = FRAME_HEIGHT * hookCenterRatio(position);
  const hookHeight = (count > 0 ? blockHeight : fontsize) + HOOK_BOX_PADDING * 2;
  const regions = {
    hook: {
      x: Math.round(FRAME_WIDTH * 0.1),
      y: Math.max(0, Math.round(centerY - hookHeight / 2)),
      w: Math.round(FRAME_WIDTH * 0.8),
      h: Math.min(FRAME_HEIGHT, Math.round(hookHeight)),
    },
  };
  if (watermark) {
    const h = Math.round(WATERMARK_FONT_SIZE * 1.2 + WATERMARK_BOX_PADDING * 2);
    const bottom = Math.round(FRAME_HEIGHT * (1 - WATERMARK_BOTTOM_RATIO)) + WATERMARK_BOX_PADDING;
    regions.watermark = { x: Math.round(FRAME_WIDTH * 0.25), y: bottom - h, w: Math.round(FRAME_WIDTH * 0.5), h };
  }
  return regions;
}

/**
 * Вертикальная раскладка хука. metrics — границы глифов шрифта (font-metrics.mjs); без них
 * берём типичные для Noto Sans Bold с кириллицей значения.
 * Возвращает line_spacing подложки, шаг строк, высоту блока и y каждой строки.
 */
export function hookLayout(lines, metrics, fontsize = HOOK_FONT_SIZE, lineHeight = HOOK_LINE_HEIGHT, position = "center") {
  const extent = (metrics && textExtent(metrics, lines.join(""), fontsize)) || {
    ascent: Math.round(fontsize * 0.95),
    height: Math.round(fontsize * 1.2),
  };
  // ffmpeg 5.1: шаг строк многострочного drawtext = высота глифов всего текста + line_spacing.
  const lineSpacing = Math.max(0, lineHeight - extent.height);
  const pitch = extent.height + lineSpacing;
  const blockHeight = extent.height + (lines.length - 1) * pitch;
  // Базовая линия строки i совпадает с базовой линией i-й строки подложки; ascent — верх строки
  // над её базовой линией (переменная drawtext), поэтому строки без высоких букв не «прыгают».
  const top = blockTop(position, blockHeight);
  const lineY = lines.map((_, i) => `${top}+${i * pitch + extent.ascent}-ascent`);
  return { lineSpacing, pitch, blockHeight, lineY, boxY: blockTop(position, "text_h") };
}

/**
 * Фильтр ffmpeg: вертикальный кадр, хук по вертикальному центру на весь ролик,
 * опциональный водяной знак над нижней зоной UI Instagram.
 * Без enable=/between(): текст не ограничен первыми секундами.
 *
 * hookTextFile — весь хук с переносами: из него рисуется только подложка (текст прозрачный),
 * ширина подложки = самая длинная строка. hookLineFiles — по файлу на строку (lines — их текст),
 * каждая центрируется своим x=(w-text_w)/2. Так получается вид PR #20 без text_align (ffmpeg 6.1+).
 */
export function buildVideoFilter({
  fontFile, hookTextFile, hookLineFiles, lines, metrics, watermarkTextFile, position = "center", styles = {},
  fontsize = HOOK_FONT_SIZE, textX = "(w-text_w)/2", lineHeight, boxPadding = HOOK_BOX_PADDING,
}) {
  const lineFiles = hookLineFiles?.length ? hookLineFiles : [hookTextFile];
  const layout = hookLayout(
    lines?.length === lineFiles.length ? lines : lineFiles.map(() => ""),
    metrics, fontsize, lineHeight ?? hookLineHeight(fontsize), position,
  );
  // Без стилей (анализ выключен/не удался) — нынешний вид: белый текст на тёмной подложке.
  const hook = drawtextColors(styles.hook ?? BASE_STYLES.dark);
  const mark = drawtextColors(styles.watermark ?? { ...BASE_STYLES.dark, boxAlpha: 0.4, borderw: 2 });
  const parts = [
    `scale=${FRAME_WIDTH}:${FRAME_HEIGHT}:force_original_aspect_ratio=increase`,
    `crop=${FRAME_WIDTH}:${FRAME_HEIGHT}`,
    "setsar=1",
    drawtext({
      fontFile,
      textFile: hookTextFile,
      fontsize,
      fontcolor: "white@0",
      lineSpacing: layout.lineSpacing,
      x: textX,
      y: layout.boxY,
      box: { color: hook.boxcolor, borderw: boxPadding },
    }),
    ...lineFiles.map((textFile, index) =>
      drawtext({
        fontFile,
        textFile,
        fontsize,
        fontcolor: hook.fontcolor,
        borderw: hook.borderw,
        bordercolor: hook.bordercolor,
        x: textX,
        y: layout.lineY[index],
      }),
    ),
  ];
  if (watermarkTextFile) {
    parts.push(
      drawtext({
        fontFile,
        textFile: watermarkTextFile,
        fontsize: WATERMARK_FONT_SIZE,
        fontcolor: mark.fontcolor,
        borderw: mark.borderw,
        bordercolor: mark.bordercolor,
        y: `h-text_h-h*${WATERMARK_BOTTOM_RATIO}`,
        box: { color: mark.boxcolor, borderw: WATERMARK_BOX_PADDING },
      }),
    );
  }
  return parts.join(",");
}

export async function resolveFontFile(candidates = FONT_CANDIDATES) {
  const list = [
    ...(process.env.REELS_FONT_FILE ? [process.env.REELS_FONT_FILE] : []),
    ...candidates,
  ];
  for (const file of list) {
    try {
      await access(file, fsConstants.R_OK);
      return file;
    } catch {
      // try the next candidate
    }
  }
  throw new Error("Noto Sans font not found. Install fonts-noto-core in the worker image.");
}

/** Сколько секунд длится ролик из фото: хватает прочитать хук. */
export const PHOTO_SECONDS = 8;
export const PHOTO_FPS = 30;

/** Расширение фото по первым байтам файла (JPEG, PNG, WebP), иначе null. */
export function imageExtension(head) {
  const b = head instanceof Uint8Array ? head : new Uint8Array(0);
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return ".jpg";
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return ".png";
  if (b.length >= 12 && String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP") return ".webp";
  return null;
}

/** Фото это или видео: по полю kind из /claim, по content_type или по самим байтам. */
export function isImageSource(asset, head) {
  if (asset?.kind === "image") return true;
  if (asset?.kind === "video") return false;
  if (typeof asset?.content_type === "string" && /^image\//i.test(asset.content_type)) return true;
  return imageExtension(head) !== null;
}

/**
 * Аргументы ffmpeg для одного ролика. Видео — как раньше. Фото — один кадр,
 * зацикленный на PHOTO_SECONDS, плюс тихая стереодорожка AAC (без звука часть
 * площадок не принимает ролик). Всё из опций ffmpeg 5.1.
 */
export function buildRenderArgs({ input, output, filter, image = false, seconds = PHOTO_SECONDS }) {
  const encode = ["-c:v", "libx264", "-preset", "superfast", "-crf", "23", "-pix_fmt", "yuv420p", "-c:a", "aac", ...CLEAN_METADATA_ARGS, "-movflags", "+faststart"];
  if (!image) return ["-y", "-i", input, "-vf", `${filter},format=yuv420p`, ...encode, output];
  return [
    "-y",
    "-loop", "1", "-framerate", String(PHOTO_FPS), "-t", String(seconds), "-i", input,
    "-f", "lavfi", "-t", String(seconds), "-i", "anullsrc=channel_layout=stereo:sample_rate=44100",
    "-vf", `${filter},format=yuv420p`,
    "-map", "0:v:0", "-map", "1:a:0",
    "-r", String(PHOTO_FPS), "-shortest",
    ...encode, "-b:a", "128k",
    output,
  ];
}
