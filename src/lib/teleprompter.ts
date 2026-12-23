export const DEFAULT_READING_SPEED = 120;
export const MAX_SPEECH_TEXT = 3_000;

export function speechWords(text: string): number {
  return text.split(/\s+/u).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
}

export type SpeechCue = { text: string; pauseAfter: boolean };

const SENTENCE_END_RE = /[.!?…]["»”')\]]*$/u;

/**
 * Склеивает одиночные переносы строк внутри одного предложения (модель иногда рвёт фразу \n),
 * сохраняя пустые строки между смысловыми блоками и переносы после конца предложения.
 */
export function normalizeSpeechText(text: string): string {
  return text
    .replace(/\r\n?/gu, "\n")
    .trim()
    .split(/\n[ \t]*\n+/u)
    .map((block) => {
      const lines = block
        .split("\n")
        .map((line) => line.replace(/\s+/gu, " ").trim())
        .filter(Boolean);
      let out = "";
      for (const line of lines) {
        if (!out) out = line;
        else if (SENTENCE_END_RE.test(out)) out += "\n" + line;
        else out += " " + line;
      }
      return out;
    })
    .filter(Boolean)
    .join("\n\n");
}

/** Делит текст на целые предложения - без разрывов посередине фразы. */
export function splitSentences(text: string): string[] {
  const flat = text.replace(/\s+/gu, " ").trim();
  if (!flat) return [];
  const parts = flat.match(/[^.!?…]+(?:[.!?…]+["»”')\]]*|$)/gu) ?? [flat];
  return parts.map((part) => part.trim()).filter((part) => speechWords(part) > 0 || part.length > 0)
    .reduce<string[]>((acc, part) => {
      if (speechWords(part) === 0 && acc.length > 0) acc[acc.length - 1] += part;
      else acc.push(part);
      return acc;
    }, []);
}

/** Не меняет слов: одна реплика суфлёра = одно целое предложение. */
export function buildSpeechCues(text: string): SpeechCue[] {
  return normalizeSpeechText(text)
    .split(/\n+/u)
    .filter((line) => speechWords(line) > 0)
    .flatMap((line) =>
      splitSentences(line)
        .filter((sentence) => speechWords(sentence) > 0)
        .map((sentence) => ({ text: sentence, pauseAfter: true })),
    );
}

export function cueMillis(cue: SpeechCue, wordsPerMinute: number): number {
  const wpm = Number.isFinite(wordsPerMinute)
    ? Math.max(60, Math.min(210, wordsPerMinute))
    : DEFAULT_READING_SPEED;
  return (Math.max(1, speechWords(cue.text)) * 60_000) / wpm + (cue.pauseAfter ? 250 : 0);
}

export function speechSeconds(text: string, wordsPerMinute = DEFAULT_READING_SPEED): number {
  return Math.ceil(
    buildSpeechCues(text).reduce((ms, cue) => ms + cueMillis(cue, wordsPerMinute), 0) / 1000,
  );
}

/** Плавный прогресс титров: 0 = начало первой фразы, cues.length = конец последней. */
export function advanceSpeechProgress(
  progress: number,
  deltaMs: number,
  cues: readonly SpeechCue[],
  wordsPerMinute: number,
): number {
  const length = cues.length;
  if (length === 0) return 0;
  let pos = Math.min(length, Math.max(0, progress));
  if (deltaMs <= 0 || pos >= length) return pos;
  let remaining = deltaMs;
  while (remaining > 0 && pos < length) {
    const index = Math.min(length - 1, Math.floor(pos));
    const duration = cueMillis(cues[index]!, wordsPerMinute);
    const msToNext = (Math.floor(pos) + 1 - pos) * duration;
    if (remaining >= msToNext) {
      pos = Math.floor(pos) + 1;
      remaining -= msToNext;
    } else {
      pos += remaining / duration;
      remaining = 0;
    }
  }
  return Math.min(length, pos);
}

export function activeCueIndex(progress: number, length: number): number {
  if (length <= 0) return 0;
  return Math.min(length - 1, Math.max(0, Math.floor(progress + 1e-6)));
}

/** Общая длительность чтения всего текста строго по заданному числу слов в минуту (без замедления к концу). */
export function totalSpeechMillis(cues: readonly SpeechCue[], wordsPerMinute: number): number {
  const wpm = Number.isFinite(wordsPerMinute)
    ? Math.max(60, Math.min(210, wordsPerMinute))
    : DEFAULT_READING_SPEED;
  const totalWords = cues.reduce((sum, cue) => sum + Math.max(1, speechWords(cue.text)), 0);
  return totalWords > 0 ? (totalWords * 60_000) / wpm : 0;
}

/** Полная вертикальная дистанция дорожки титров (px), по которой текст едет с постоянной скоростью. */
export function computeTotalTrackDistance(
  cueOffsets: readonly number[],
  cueHeights: readonly number[],
  fallbackStepPx: number,
): number {
  const length = cueOffsets.length;
  if (length === 0) return 0;
  const step = Math.max(24, fallbackStepPx);
  const base = cueOffsets[0] ?? 0;
  const measured = length > 1 && (cueOffsets[length - 1] ?? 0) > base;
  if (!measured) return length * step;
  const lastOffset = (cueOffsets[length - 1] ?? base) - base;
  const lastHeight = cueHeights[length - 1] ?? 0;
  return Math.max(step, lastOffset + (lastHeight > 0 ? lastHeight + 20 : step));
}

/** Смещение (в долях [0..1]) начала заданной реплики на дорожке с постоянной скоростью. */
export function fractionForCueIndex(
  index: number,
  cues: readonly SpeechCue[],
  cueOffsets: readonly number[],
  totalPx: number,
): number {
  const length = cues.length;
  if (length === 0 || index <= 0) return 0;
  if (index >= length) return 1;
  const base = cueOffsets[0] ?? 0;
  const measured = length > 1 && (cueOffsets[length - 1] ?? 0) > base && totalPx > 0;
  if (measured) {
    return Math.min(1, Math.max(0, ((cueOffsets[index] ?? base) - base) / totalPx));
  }
  const totalWords = cues.reduce((sum, cue) => sum + Math.max(1, speechWords(cue.text)), 0);
  if (totalWords <= 0) return index / length;
  let before = 0;
  for (let i = 0; i < index; i++) before += Math.max(1, speechWords(cues[i]!.text));
  return Math.min(1, Math.max(0, before / totalWords));
}

/** Индекс активной реплики по текущей доле прокрутки [0..1]. */
export function cueIndexForFraction(
  fraction: number,
  cues: readonly SpeechCue[],
  cueOffsets: readonly number[],
  totalPx: number,
): number {
  const length = cues.length;
  if (length <= 0) return 0;
  const clamped = Math.min(1, Math.max(0, fraction));
  const base = cueOffsets[0] ?? 0;
  const measured = length > 1 && (cueOffsets[length - 1] ?? 0) > base && totalPx > 0;
  if (measured) {
    const offsetPx = clamped * totalPx;
    let active = 0;
    for (let i = 1; i < length; i++) {
      if ((cueOffsets[i] ?? base) - base <= offsetPx + 1) active = i;
      else break;
    }
    return active;
  }
  const totalWords = cues.reduce((sum, cue) => sum + Math.max(1, speechWords(cue.text)), 0);
  if (totalWords <= 0) return Math.min(length - 1, Math.floor(clamped * length + 1e-6));
  const targetWord = clamped * totalWords + 1e-6;
  let acc = 0;
  for (let i = 0; i < length; i++) {
    acc += Math.max(1, speechWords(cues[i]!.text));
    if (targetWord < acc) return i;
  }
  return length - 1;
}

/** Вычисляет вертикальное смещение дорожки титров (в px) для плавной прокрутки вверх. */
export function computeCreditsOffset(
  progress: number,
  cueOffsets: readonly number[],
  cueHeights: readonly number[],
  fallbackStepPx: number,
): number {
  const length = cueOffsets.length;
  if (length === 0) return 0;
  const clamped = Math.min(length, Math.max(0, progress));
  const step = Math.max(24, fallbackStepPx);
  const index = Math.min(length - 1, Math.floor(clamped));
  const frac = clamped - index;

  const base = cueOffsets[0] ?? 0;
  const measured = length > 1 && (cueOffsets[length - 1] ?? 0) > base;

  const startY = measured ? (cueOffsets[index] ?? 0) - base : index * step;
  if (index < length - 1) {
    const nextY = measured ? (cueOffsets[index + 1] ?? 0) - base : (index + 1) * step;
    return Math.max(0, startY + (nextY - startY) * frac);
  }
  const lastHeight = cueHeights[index] ?? 0;
  const tailStep = lastHeight > 0 ? lastHeight + 20 : step;
  return Math.max(0, startY + tailStep * Math.min(1, frac));
}

export type ParsedYappingReply = {
  openings: string[];
  script: string;
};

function stripInlineMarkdown(line: string): string {
  return line
    .replace(/^#{1,6}\s+/u, "")
    .replace(/\*\*([^*]+)\*\*/gu, "$1")
    .replace(/__([^_]+)__/gu, "$1")
    .replace(/^[*_]+|[*_]+$/gu, "")
    .trim();
}

function stripOpeningPrefix(line: string): string {
  const cleaned = stripInlineMarkdown(line)
    .replace(/^(?:\d+[.)]\s+|[-–—•*]\s+)/u, "")
    .trim();
  if (
    (cleaned.startsWith("«") && cleaned.endsWith("»")) ||
    (cleaned.startsWith('"') && cleaned.endsWith('"'))
  ) {
    return cleaned.slice(1, -1).trim();
  }
  return cleaned;
}

const OPENINGS_HEADER_RE =
  /(?:вариант\S*\s+перв\S*\s+фраз|перв\S*\s+фраз|хук\S*\s+для\s+старта|opening\s+line|first\s+line)/iu;
const SCRIPT_HEADER_RE =
  /(?:текст\s+для\s+(?:теле)?суфл|текст\s+для\s+озвуч|разговорн\S*\s+текст|сценарий\s+для\s+(?:теле)?суфл|teleprompter\s+script|spoken\s+script)/iu;
const LIST_ITEM_RE = /^(?:\d+[.)]\s+|[-–—•*]\s+)/u;

/** Извлекает 3 варианта первой фразы и текст для телесуфлёра из ответа OKI на сценарий «Яппинг». */
export function parseYappingTeleprompterReply(rawText: string): ParsedYappingReply {
  const sanitized = rawText
    .replace(/\[\[oki-next:[^\]]*\]\]/giu, "")
    .replace(/\r\n/g, "\n")
    .trim();
  if (!sanitized) return { openings: [], script: "" };

  const lines = sanitized.split("\n");
  let section: "none" | "openings" | "script" = "none";
  const openings: string[] = [];
  const scriptLines: string[] = [];
  const fallbackLines: string[] = [];
  let sawBlankInOpenings = false;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      if (section === "openings" && openings.length > 0) sawBlankInOpenings = true;
      continue;
    }

    const headingCandidate = stripInlineMarkdown(trimmed).replace(/:+$/u, "").trim();
    const isShortHeading = headingCandidate.length <= 90;

    if (isShortHeading && OPENINGS_HEADER_RE.test(headingCandidate) && !LIST_ITEM_RE.test(trimmed)) {
      section = "openings";
      sawBlankInOpenings = false;
      continue;
    }
    if (isShortHeading && SCRIPT_HEADER_RE.test(headingCandidate) && !LIST_ITEM_RE.test(trimmed)) {
      section = "script";
      sawBlankInOpenings = false;
      continue;
    }

    if (section === "openings") {
      if (sawBlankInOpenings && !LIST_ITEM_RE.test(trimmed) && openings.length >= 2) {
        section = "script";
        const cleaned = stripInlineMarkdown(trimmed);
        if (cleaned) scriptLines.push(cleaned);
        continue;
      }
      if (LIST_ITEM_RE.test(trimmed) || openings.length < 3) {
        const item = stripOpeningPrefix(trimmed);
        if (item && speechWords(item) > 0 && openings.length < 5) {
          openings.push(item);
        }
      } else {
        section = "script";
        const cleaned = stripInlineMarkdown(trimmed);
        if (cleaned) scriptLines.push(cleaned);
      }
      continue;
    }

    const cleaned = stripInlineMarkdown(trimmed);
    if (!cleaned) continue;
    if (section === "script") {
      scriptLines.push(cleaned);
    } else {
      fallbackLines.push(cleaned);
    }
  }

  const script = (scriptLines.length > 0 ? scriptLines : fallbackLines).join("\n").trim();
  if (!script && openings.length > 0) {
    return { openings: [], script: openings.join("\n") };
  }
  return { openings, script };
}

/** Склеивает выбранную первую фразу с основным текстом для телесуфлёра без дублирования. */
export function combineOpeningAndScript(script: string, opening?: string | null): string {
  const cleanScript = script.trim();
  const cleanOpening = (opening ?? "").trim();
  if (!cleanOpening) return cleanScript;
  if (!cleanScript) return cleanOpening;
  if (cleanScript.toLowerCase().startsWith(cleanOpening.toLowerCase())) return cleanScript;
  return cleanOpening + "\n" + cleanScript;
}
