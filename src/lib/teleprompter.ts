export const DEFAULT_READING_SPEED = 120;
export const MAX_SPEECH_TEXT = 3_000;

export function speechWords(text: string): number {
  return text.split(/\s+/u).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
}

type Cue = { text: string; pauseAfter: boolean };

/** Не меняет слов: длинные абзацы автоматически переносятся ближе к объективу. */
export function buildSpeechCues(text: string): Cue[] {
  return text
    .trim()
    .split(/\r?\n+/u)
    .filter((line) => speechWords(line) > 0)
    .flatMap((line) => {
      const words = line.trim().split(/\s+/u);
      const cues: Cue[] = [];
      for (let i = 0; i < words.length; i += 7) {
        cues.push({ text: words.slice(i, i + 7).join(" "), pauseAfter: i + 7 >= words.length });
      }
      return cues;
    });
}

export function cueMillis(cue: Cue, wordsPerMinute: number): number {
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
