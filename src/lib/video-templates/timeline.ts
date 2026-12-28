import type { VideoTemplate } from "./schema";

export interface WordTiming {
  word: string;
  start: number;
  end: number;
  confidence?: number;
}

export interface CaptionGroup {
  index: number;
  start: number;
  end: number;
  text: string;
  words: WordTiming[];
}

export interface ResolvedScene {
  id: string;
  start: number;
  end: number;
  source: string;
  punch_in: number;
  pan_x: number;
  pan_y: number;
  transition_out: string;
  transition_frames: number;
}

export interface ResolvedSfx {
  id: string;
  at_s: number;
  gain_db: number;
}

export interface ResolvedOverlay {
  id: string;
  type: "title" | "badge" | "lower_third" | "progress_bar" | "sticker";
  text: string;
  start: number;
  end: number;
  animation: string;
  x_pct: number;
  y_pct: number;
  bg_color: string;
  text_color: string;
  font_size_px: number;
}

export interface ResolvedTimeline {
  durationSec: number;
  fps: number;
  scenes: ResolvedScene[];
  overlays: ResolvedOverlay[];
  captionGroups: CaptionGroup[];
  sfx: ResolvedSfx[];
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function groupWordsIntoCaptions(
  words: WordTiming[],
  grouping: { max_words: number; max_chars: number },
): CaptionGroup[] {
  const groups: CaptionGroup[] = [];
  const maxWords = Math.max(1, grouping.max_words);
  const maxChars = Math.max(4, grouping.max_chars);

  let current: WordTiming[] = [];
  let currentChars = 0;

  const flush = () => {
    if (!current.length) return;
    groups.push({
      index: groups.length,
      start: round3(current[0].start),
      end: round3(current[current.length - 1].end),
      text: current.map((w) => w.word).join(" "),
      words: current,
    });
    current = [];
    currentChars = 0;
  };

  for (const w of words) {
    const clean = w.word.trim();
    if (!clean) continue;
    const nextChars = current.length ? currentChars + 1 + clean.length : clean.length;
    const prevWord = current[current.length - 1];
    const longPause = prevWord ? w.start - prevWord.end > 0.45 : false;
    const prevEndedSentence = prevWord ? /[.!?…]$/.test(prevWord.word) : false;

    if (
      current.length > 0 &&
      (current.length >= maxWords || nextChars > maxChars || longPause || prevEndedSentence)
    ) {
      flush();
    }
    current.push({ ...w, word: clean });
    currentChars = current.map((x) => x.word).join(" ").length;
  }
  flush();
  return groups;
}

export function resolveTemplateTimeline(
  template: VideoTemplate,
  input: {
    words: WordTiming[];
    voiceDurationSec: number;
    slotValues?: Record<string, string>;
  },
): ResolvedTimeline {
  const slotValues = input.slotValues ?? {};
  const rawVoice = Math.max(0.5, input.voiceDurationSec || 0);
  const targetDuration =
    template.duration.mode === "fixed"
      ? template.duration.target_s ?? template.duration.min_s
      : Math.min(template.duration.max_s, Math.max(template.duration.min_s, rawVoice));
  const durationSec = round3(Math.max(rawVoice, targetDuration));

  const refMaxEnd = Math.max(
    0.1,
    ...template.scenes.map((s) => s.end),
    ...template.overlays.map((o) => o.end),
  );
  const scale = template.duration.mode === "follow_voice" ? durationSec / refMaxEnd : 1;

  const mapTime = (sec: number, wordIdx?: number, isEnd = false): number => {
    if (typeof wordIdx === "number" && input.words[wordIdx]) {
      return round3(isEnd ? input.words[wordIdx].end : input.words[wordIdx].start);
    }
    return round3(Math.min(durationSec, Math.max(0, sec * scale)));
  };

  const scenes: ResolvedScene[] = template.scenes.map((scene) => {
    const start = mapTime(scene.start, scene.start_word, false);
    const end = Math.max(start + 0.1, mapTime(scene.end, scene.end_word, true));
    return {
      id: scene.id,
      start,
      end: round3(Math.min(durationSec, end)),
      source: scene.source,
      punch_in: scene.camera?.punch_in ?? 1,
      pan_x: scene.camera?.pan_x ?? 0,
      pan_y: scene.camera?.pan_y ?? 0,
      transition_out: scene.transition_out?.type ?? "hard_cut",
      transition_frames: scene.transition_out?.duration_frames ?? 0,
    };
  });

  const overlays: ResolvedOverlay[] = template.overlays.map((overlay, idx) => {
    const start = mapTime(overlay.start, overlay.start_word, false);
    const end = Math.max(start + 0.2, mapTime(overlay.end, overlay.end_word, true));
    const slotText = overlay.text_slot ? slotValues[overlay.text_slot] : undefined;
    const text = (slotText ?? overlay.text ?? "").trim();
    return {
      id: overlay.id ?? `overlay-${idx + 1}`,
      type: overlay.type,
      text,
      start,
      end: round3(Math.min(durationSec, end)),
      animation: overlay.animation ?? "slide_in_left",
      x_pct: overlay.position?.x_pct ?? 8,
      y_pct: overlay.position?.y_pct ?? 16,
      bg_color: overlay.style?.bg_color ?? "#111111D9",
      text_color: overlay.style?.text_color ?? "#FFFFFF",
      font_size_px: overlay.style?.font_size_px ?? 48,
    };
  });

  const captionGroups = groupWordsIntoCaptions(input.words, template.captions.grouping);
  const sfx: ResolvedSfx[] = (template.audio?.sfx ?? [])
    .map((item) => ({
      id: item.id,
      at_s: round3(Math.min(durationSec, Math.max(0, item.at_s * scale))),
      gain_db: item.gain_db ?? -12,
    }))
    .filter((item) => item.at_s < durationSec);

  return {
    durationSec,
    fps: template.canvas.fps,
    scenes,
    overlays,
    captionGroups,
    sfx,
  };
}

/** Убирает знаки ударения (U+0301 и '+' перед гласной) - в субтитры и alignment всегда идёт чистый текст. */
export function stripStressMarks(text: string): string {
  return String(text ?? "")
    .replace(/\u0301/g, "")
    .replace(/\+(?=[аеёиоуыэюяАЕЁИОУЫЭЮЯ])/g, "");
}

/** Точка разделения текста на канал озвучки (ttsText с ударениями) и канал субтитров/alignment (captionText без ударений). */
export function splitScriptTextChannels(input: { scriptText: string; ttsText?: string; captionText?: string }): {
  ttsText: string;
  captionText: string;
} {
  const ttsText = (input.ttsText ?? input.scriptText ?? "").trim();
  const captionText = stripStressMarks(input.captionText ?? input.scriptText ?? ttsText).trim();
  return { ttsText, captionText };
}
