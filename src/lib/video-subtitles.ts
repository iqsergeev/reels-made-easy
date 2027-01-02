import { IG_REELS_SAFE_BOTTOM, IG_REELS_SAFE_RIGHT, IG_REELS_SAFE_TOP } from "./ig-content-sizes";
/**
 * Общие типы, стили и генератор .ass субтитров с пословной подсветкой для роликов xReels.
 * Чистый модуль без зависимостей от браузера и Node - используется на сервере и в клиенте.
 */

export type SubtitleWord = {
  startSec: number;
  endSec: number;
  word: string;
};

export type SubtitleSegment = {
  id: string;
  startSec: number;
  endSec: number;
  text: string;
  words?: SubtitleWord[] | undefined;
};

export type SubtitleStyleId = "classic" | "pill" | "bold" | "minimal" | "karaoke" | "cinema";

export type SubtitleStyleSpec = {
  id: SubtitleStyleId;
  name: string;
  description: string;
  sample: string;
  uppercase?: boolean;
};

export const SUBTITLE_STYLES: readonly SubtitleStyleSpec[] = [
  {
    id: "classic",
    name: "Классика",
    description: "Белый текст с тёмной обводкой и выделением активного слова",
    sample: "Белый с обводкой",
  },
  {
    id: "pill",
    name: "На плашке",
    description: "Тёмная подложка за строкой - читается на любом фоне",
    sample: "Тёмная плашка",
  },
  {
    id: "bold",
    name: "Крупный акцент",
    description: "Жирный верхний регистр в нижней трети с акцентом на слове",
    sample: "КРУПНЫЙ ТЕКСТ",
    uppercase: true,
  },
  {
    id: "minimal",
    name: "Минимализм",
    description: "Аккуратные компактные субтитры в безопасной зоне снизу",
    sample: "Тихий стиль",
  },
  {
    id: "karaoke",
    name: "Караоке",
    description: "Яркая подсветка текущего слова с плотной тёмной обводкой",
    sample: "ЯРКОЕ СЛОВО",
    uppercase: true,
  },
  {
    id: "cinema",
    name: "Кино",
    description: "Аккуратные титры с увеличенным межбуквенным интервалом",
    sample: "К И Н О",
    uppercase: true,
  },
] as const;

export const DEFAULT_SUBTITLE_STYLE: SubtitleStyleId = "classic";
export const MAX_STITCH_VIDEOS = 5;

export function isSubtitleStyleId(value: string): value is SubtitleStyleId {
  return value === "classic" || value === "pill" || value === "bold" || value === "minimal" || value === "karaoke" || value === "cinema";
}

/** Экранирование спецсимволов ASS, чтобы скобки и слэши из текста не ломали теги. */
export function escapeAssText(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\{/g, "\\{")
    .replace(/\}/g, "\\}")
    .replace(/\r?\n/g, "\\N");
}

/** Формат времени ASS: H:MM:SS.cc (сотые доли секунды). */
export function formatAssTime(sec: number): string {
  const safe = Number.isFinite(sec) && sec > 0 ? sec : 0;
  const totalCs = Math.round(safe * 100);
  const cs = totalCs % 100;
  const totalSec = Math.floor(totalCs / 100);
  const s = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const m = totalMin % 60;
  const h = Math.floor(totalMin / 60);
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

/** Короткий таймкод для интерфейса: MM:SS. */
export function formatTimecode(sec: number): string {
  const safe = Number.isFinite(sec) && sec > 0 ? Math.floor(sec) : 0;
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function normalizeToken(word: string): string {
  return word.trim().toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
}

/**
 * Возвращает массив слов с таймкодами для сегмента.
 * Если пользователь поправил текст (исправил опечатку, добавил или удалил слова),
 * таймкоды пропорционально перераспределяются по длине слов внутри [startSec, endSec].
 */
export function redistributeSegmentWords(segment: SubtitleSegment): SubtitleWord[] {
  const cleanText = segment.text.trim().replace(/\s+/g, " ");
  if (!cleanText) return [];
  const tokens = cleanText.split(" ").filter(Boolean);
  if (tokens.length === 0) return [];

  const start = Math.max(0, Number.isFinite(segment.startSec) ? segment.startSec : 0);
  const end = Math.max(start + 0.1, Number.isFinite(segment.endSec) ? segment.endSec : start + 1);

  const existing = segment.words?.filter((w) => w.word.trim().length > 0) ?? [];
  if (existing.length === tokens.length) {
    const exactMatch = existing.every((w, i) => normalizeToken(w.word) === normalizeToken(tokens[i]!));
    if (exactMatch) {
      return existing.map((w, i) => {
        const ws = Math.max(start, Math.min(end, Number.isFinite(w.startSec) ? w.startSec : start));
        const we = Math.max(ws + 0.04, Math.min(end, Number.isFinite(w.endSec) ? w.endSec : ws + 0.2));
        return { startSec: ws, endSec: we, word: tokens[i]! };
      });
    }
  }

  const weights = tokens.map((tok) => Math.max(1, tok.replace(/[^\p{L}\p{N}]/gu, "").length || tok.length));
  const totalWeight = weights.reduce((acc, w) => acc + w, 0);
  const totalDur = end - start;
  let cursor = start;

  return tokens.map((tok, i) => {
    const isLast = i === tokens.length - 1;
    const slice = isLast ? end - cursor : (totalDur * weights[i]!) / totalWeight;
    const wordStart = cursor;
    const wordEnd = isLast ? end : Math.min(end, Math.max(wordStart + 0.04, wordStart + slice));
    cursor = wordEnd;
    return {
      startSec: Number(wordStart.toFixed(3)),
      endSec: Number(wordEnd.toFixed(3)),
      word: tok,
    };
  });
}

/** Группирует слова в короткие читаемые фразы по 3-5 слов на кадр. */
export function groupWordsIntoChunks(words: SubtitleWord[], maxWords = 4, maxChars = 28): SubtitleWord[][] {
  if (words.length === 0) return [];
  const chunks: SubtitleWord[][] = [];
  let current: SubtitleWord[] = [];
  let currentChars = 0;

  for (let i = 0; i < words.length; i++) {
    const w = words[i]!;
    const prev = current[current.length - 1];
    const gap = prev ? w.startSec - prev.endSec : 0;
    const wouldOverflowWords = current.length >= maxWords;
    const wouldOverflowChars = current.length > 0 && currentChars + 1 + w.word.length > maxChars;
    const sentenceEndPrev = prev ? /[.!?…]$/.test(prev.word) : false;

    if (current.length > 0 && (wouldOverflowWords || wouldOverflowChars || gap > 0.7 || sentenceEndPrev)) {
      chunks.push(current);
      current = [];
      currentChars = 0;
    }

    current.push(w);
    currentChars += (current.length > 1 ? 1 : 0) + w.word.length;
  }

  if (current.length > 0) chunks.push(current);
  return chunks;
}

type AssStyleConfig = {
  fontSize: number;
  bold: number;
  primary: string;
  outlineColour: string;
  backColour: string;
  borderStyle: number;
  outline: number;
  shadow: number;
  marginV: number;
  activeOverride: string;
  inactiveOverride: string;
  uppercase: boolean;
  maxWords: number;
  maxChars: number;
};

function styleConfigFor(styleId: SubtitleStyleId, playResX: number, playResY: number): AssStyleConfig {
  const isLandscape = playResX > playResY;
  const scale = isLandscape ? playResY / 1080 : playResY / 1920;
  const px = (n: number) => Math.max(16, Math.round(n * scale));

  switch (styleId) {
    case "pill":
      return {
        fontSize: px(isLandscape ? 48 : 58),
        bold: -1,
        primary: "&H00D8D8D8",
        outlineColour: "&H78000000",
        backColour: "&H78000000",
        borderStyle: 3,
        outline: Math.max(8, px(isLandscape ? 12 : 14)),
        shadow: 0,
        marginV: px(isLandscape ? 76 : IG_REELS_SAFE_BOTTOM + 24),
        activeOverride: "{\\c&H00FFFFFF&\\b1\\fscx106\\fscy106}",
        inactiveOverride: "{\\c&H00C8C8C8&\\b0\\fscx100\\fscy100}",
        uppercase: false,
        maxWords: isLandscape ? 6 : 4,
        maxChars: isLandscape ? 42 : 26,
      };
    case "bold":
      return {
        fontSize: px(isLandscape ? 58 : 72),
        bold: -1,
        primary: "&H00E0E0E0",
        outlineColour: "&H00000000",
        backColour: "&H80000000",
        borderStyle: 1,
        outline: Math.max(3, px(isLandscape ? 5 : 6)),
        shadow: Math.max(1, px(3)),
        marginV: px(isLandscape ? 88 : IG_REELS_SAFE_BOTTOM + 24),
        activeOverride: "{\\c&H00FFFFFF&\\b1\\fscx110\\fscy110\\bord" + Math.max(4, px(isLandscape ? 7 : 8)) + "}",
        inactiveOverride: "{\\c&H00B8B8B8&\\b1\\fscx100\\fscy100\\bord" + Math.max(3, px(isLandscape ? 5 : 6)) + "}",
        uppercase: true,
        maxWords: isLandscape ? 5 : 3,
        maxChars: isLandscape ? 34 : 20,
      };
    case "karaoke":
      return {
        fontSize: px(isLandscape ? 54 : 66),
        bold: -1,
        primary: "&H00EAEAEA",
        outlineColour: "&H00000000",
        backColour: "&H90000000",
        borderStyle: 1,
        outline: Math.max(4, px(isLandscape ? 5 : 7)),
        shadow: Math.max(2, px(3)),
        marginV: px(isLandscape ? 82 : IG_REELS_SAFE_BOTTOM + 24),
        activeOverride: "{\\c&H00FFFFFF&\\b1\\fscx114\\fscy114}",
        inactiveOverride: "{\\c&H00E8E8E8&\\b1\\fscx100\\fscy100}",
        uppercase: true,
        maxWords: isLandscape ? 5 : 3,
        maxChars: isLandscape ? 32 : 20,
      };
    case "cinema":
      return {
        fontSize: px(isLandscape ? 40 : 46),
        bold: 0,
        primary: "&H00F2F2F2",
        outlineColour: "&H60000000",
        backColour: "&H50000000",
        borderStyle: 1,
        outline: Math.max(2, px(3)),
        shadow: Math.max(1, px(2)),
        marginV: px(isLandscape ? 70 : IG_REELS_SAFE_BOTTOM + 28),
        activeOverride: "{\\c&H00FFFFFF&\\b1\\fsp3}",
        inactiveOverride: "{\\c&H00C8C8C8&\\b0\\fsp3}",
        uppercase: true,
        maxWords: isLandscape ? 6 : 4,
        maxChars: isLandscape ? 40 : 26,
      };
    case "minimal":
      return {
        fontSize: px(isLandscape ? 42 : 48),
        bold: 0,
        primary: "&H00E6E6E6",
        outlineColour: "&H40000000",
        backColour: "&H60000000",
        borderStyle: 1,
        outline: Math.max(2, px(3)),
        shadow: Math.max(1, px(2)),
        marginV: px(isLandscape ? 64 : IG_REELS_SAFE_BOTTOM + 24),
        activeOverride: "{\\c&H00FFFFFF&\\b1}",
        inactiveOverride: "{\\c&H00C0C0C0&\\b0}",
        uppercase: false,
        maxWords: isLandscape ? 7 : 5,
        maxChars: isLandscape ? 48 : 34,
      };
    case "classic":
    default:
      return {
        fontSize: px(isLandscape ? 52 : 62),
        bold: -1,
        primary: "&H00DCDCDC",
        outlineColour: "&H00000000",
        backColour: "&H64000000",
        borderStyle: 1,
        outline: Math.max(3, px(5)),
        shadow: Math.max(1, px(2)),
        marginV: px(isLandscape ? 76 : IG_REELS_SAFE_BOTTOM + 24),
        activeOverride: "{\\c&H00FFFFFF&\\b1\\fscx108\\fscy108}",
        inactiveOverride: "{\\c&H00CCCCCC&\\b0\\fscx100\\fscy100}",
        uppercase: false,
        maxWords: isLandscape ? 6 : 4,
        maxChars: isLandscape ? 42 : 28,
      };
  }
}

/**
 * Генерирует готовый ASS v4+ скрипт субтитров с пословной подсветкой и безопасными отступами.
 * Использует DejaVu Sans (установлен в контейнере xreels-web и поддерживает кириллицу).
 */
export function buildAssSubtitles(
  segments: readonly SubtitleSegment[],
  styleId: SubtitleStyleId = DEFAULT_SUBTITLE_STYLE,
  options?: { playResX?: number; playResY?: number; openingHook?: { text: string; durationSec?: number } },
): string {
  const playResX = Math.max(320, Math.round(options?.playResX ?? 1080));
  const playResY = Math.max(320, Math.round(options?.playResY ?? 1920));
  const cfg = styleConfigFor(styleId, playResX, playResY);
  const marginX = Math.max(36, Math.round(playResX * 0.065));
  const marginR = playResX > playResY ? marginX : Math.max(marginX, Math.round((playResX * IG_REELS_SAFE_RIGHT) / 1080));

  const lines: string[] = [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${playResX}`,
    `PlayResY: ${playResY}`,
    "WrapStyle: 2",
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Default,DejaVu Sans,${cfg.fontSize},${cfg.primary},&H00FFFFFF,${cfg.outlineColour},${cfg.backColour},${cfg.bold},0,0,0,100,100,0,0,${cfg.borderStyle},${cfg.outline},${cfg.shadow},2,${marginX},${marginR},${cfg.marginV},1`,
    `Style: Hook,DejaVu Sans,${Math.max(28, Math.round(cfg.fontSize * 0.96))},&H00FFFFFF,&H00FFFFFF,&H90000000,&H90000000,-1,0,0,0,100,100,0,0,3,${Math.max(10, Math.round(playResY * 0.008))},0,8,${marginX},${marginR},${Math.round((playResY * (IG_REELS_SAFE_TOP + 36)) / 1920)},1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];

  const hookText = options?.openingHook?.text?.trim();
  if (hookText) {
    const hookDur = Math.max(1.2, Math.min(4.5, Number(options?.openingHook?.durationSec ?? 2.6)));
    lines.push(`Dialogue: 1,${formatAssTime(0.1)},${formatAssTime(hookDur)},Hook,,0,0,0,,${escapeAssText(hookText)}`);
  }

  const sortedSegments = [...segments]
    .filter((s) => s.text.trim().length > 0)
    .sort((a, b) => a.startSec - b.startSec);

  for (const seg of sortedSegments) {
    const words = redistributeSegmentWords(seg);
    const chunks = groupWordsIntoChunks(words, cfg.maxWords, cfg.maxChars);

    for (const chunk of chunks) {
      for (let activeIdx = 0; activeIdx < chunk.length; activeIdx++) {
        const current = chunk[activeIdx]!;
        const next = chunk[activeIdx + 1];
        const evStart = current.startSec;
        const evEnd = next ? Math.max(evStart + 0.04, next.startSec) : Math.max(evStart + 0.08, current.endSec);

        const rendered = chunk
          .map((w, idx) => {
            const raw = cfg.uppercase ? w.word.toUpperCase() : w.word;
            const escaped = escapeAssText(raw);
            return `${idx === activeIdx ? cfg.activeOverride : cfg.inactiveOverride}${escaped}`;
          })
          .join(" ");

        lines.push(`Dialogue: 0,${formatAssTime(evStart)},${formatAssTime(evEnd)},Default,,0,0,0,,${rendered}`);
      }
    }
  }

  return lines.join("\n") + "\n";
}

export type ActiveSubtitleCue = {
  segmentId: string;
  words: SubtitleWord[];
  activeWordIndex: number;
  /** true - видео ещё до первой фразы: показываем первую фразу как статичное превью стиля. */
  isStaticPreview: boolean;
};

/**
 * Активная фраза субтитров на момент currentTimeSec - с той же разбивкой на короткие куски
 * и тем же перераспределением таймкодов, что и генератор .ass, чтобы превью совпадало с вшитым видео.
 */
export function findActiveSubtitleCue(
  segments: readonly SubtitleSegment[],
  currentTimeSec: number,
  styleId: SubtitleStyleId = DEFAULT_SUBTITLE_STYLE,
  options?: { isLandscape?: boolean },
): ActiveSubtitleCue | null {
  const cfg = options?.isLandscape
    ? styleConfigFor(styleId, 1920, 1080)
    : styleConfigFor(styleId, 1080, 1920);
  const t = Number.isFinite(currentTimeSec) && currentTimeSec > 0 ? currentTimeSec : 0;
  const sorted = [...segments].filter((s) => s.text.trim().length > 0).sort((a, b) => a.startSec - b.startSec);
  let first: ActiveSubtitleCue | null = null;
  for (const seg of sorted) {
    const chunks = groupWordsIntoChunks(redistributeSegmentWords(seg), cfg.maxWords, cfg.maxChars);
    for (const chunk of chunks) {
      if (!first && chunk.length) first = { segmentId: seg.id, words: chunk, activeWordIndex: 0, isStaticPreview: true };
      const start = chunk[0]!.startSec;
      const end = Math.max(start + 0.08, chunk[chunk.length - 1]!.endSec);
      if (t >= start && t < end) {
        let idx = 0;
        for (let i = 0; i < chunk.length; i++) if (t >= chunk[i]!.startSec) idx = i;
        return { segmentId: seg.id, words: chunk, activeWordIndex: idx, isStaticPreview: false };
      }
    }
  }
  if (first && sorted.length && t < sorted[0]!.startSec + 0.001) return first;
  return null;
}
