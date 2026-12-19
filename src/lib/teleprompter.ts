export const DEFAULT_READING_SPEED = 120;
export const MAX_SPEECH_TEXT = 3_000;

export function speechWords(text: string): number {
  return text.split(/\s+/u).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
}

export type SpeechCue = { text: string; pauseAfter: boolean };

/** Не меняет слов: длинные абзацы автоматически переносятся ближе к объективу. */
export function buildSpeechCues(text: string): SpeechCue[] {
  return text
    .trim()
    .split(/\r?\n+/u)
    .filter((line) => speechWords(line) > 0)
    .flatMap((line) => {
      const words = line.trim().split(/\s+/u);
      const cues: SpeechCue[] = [];
      for (let i = 0; i < words.length; i += 7) {
        cues.push({ text: words.slice(i, i + 7).join(" "), pauseAfter: i + 7 >= words.length });
      }
      return cues;
    });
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
