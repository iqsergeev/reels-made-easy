import { access } from "node:fs/promises";
import { constants as fsConstants } from "node:fs";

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
export const WATERMARK_BOTTOM_RATIO = 0.11;
export const HOOK_FONT_SIZE = 64;
export const WATERMARK_FONT_SIZE = 32;
export const DEMO_WATERMARK = {
  ru: "Хитрые Reels · демо",
  en: "Clever Reels · demo",
};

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

function drawtext({ fontFile, textFile, fontsize, y, boxcolor, boxborderw, borderw }) {
  return [
    `drawtext=fontfile=${escapeFilterPath(fontFile)}`,
    `textfile=${escapeFilterPath(textFile)}`,
    `fontsize=${fontsize}`,
    "fontcolor=white",
    `borderw=${borderw}`,
    "bordercolor=black@0.85",
    "box=1",
    `boxcolor=${boxcolor}`,
    `boxborderw=${boxborderw}`,
    "line_spacing=10",
    "text_align=center",
    "x=(w-text_w)/2",
    `y=${y}`,
  ].join(":");
}

/**
 * Фильтр ffmpeg: вертикальный кадр, хук по вертикальному центру на весь ролик,
 * опциональный водяной знак над нижней зоной UI Instagram.
 * Без enable=/between(): текст не ограничен первыми секундами.
 */
export function buildVideoFilter({ fontFile, hookTextFile, watermarkTextFile }) {
  const parts = [
    `scale=${FRAME_WIDTH}:${FRAME_HEIGHT}:force_original_aspect_ratio=increase`,
    `crop=${FRAME_WIDTH}:${FRAME_HEIGHT}`,
    "setsar=1",
    drawtext({
      fontFile,
      textFile: hookTextFile,
      fontsize: HOOK_FONT_SIZE,
      y: "(h-text_h)/2",
      boxcolor: "black@0.45",
      boxborderw: 24,
      borderw: 4,
    }),
  ];
  if (watermarkTextFile) {
    parts.push(
      drawtext({
        fontFile,
        textFile: watermarkTextFile,
        fontsize: WATERMARK_FONT_SIZE,
        y: `h-text_h-h*${WATERMARK_BOTTOM_RATIO}`,
        boxcolor: "black@0.4",
        boxborderw: 14,
        borderw: 2,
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
