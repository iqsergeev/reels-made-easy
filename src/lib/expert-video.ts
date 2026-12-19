/**
 * «Экспертное видео»: чистые правила без сети.
 * Сценарий на 30-45 секунд, оценка длительности, субтитры и запасной текст.
 */
import { estimateSpeechSeconds } from "./avatar-video";
import { sanitizeDashes } from "./hook-text";
import { OKI_DEFAULT_VOICE_ID, isAllowedOkiVoiceId } from "./oki-voices";

export const EXPERT_VIDEO_MODEL = "kling-avatar";
export const EXPERT_VIDEO_COST = 32;
export const EXPERT_SCRIPT_MIN = 80;
export const EXPERT_SCRIPT_MAX = 900;
export const EXPERT_SCRIPT_TARGET_MIN = 340;
export const EXPERT_SCRIPT_TARGET_MAX = 510;
export const EXPERT_TOPIC_MAX = 240;
export const EXPERT_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const EXPERT_PHOTO_MAX = 10 * 1024 * 1024;

export function expertWordCount(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean);
  return words.length;
}

export function expertSpeechSeconds(text: string): number {
  return estimateSpeechSeconds(text);
}

export function expertDurationHint(seconds: number, lang: "ru" | "en" = "ru"): string {
  if (!seconds) return lang === "en" ? "Length depends on the script" : "Длина зависит от сценария";
  if (lang === "en") return `About ${seconds} sec`;
  return `Около ${seconds} сек`;
}

export function cleanExpertScript(text: string): string {
  return sanitizeDashes(text.replace(/\s+/g, " ").trim()).slice(0, EXPERT_SCRIPT_MAX);
}

export function resolveExpertVoiceId(id: string | null | undefined): string {
  return isAllowedOkiVoiceId(id) ? id : OKI_DEFAULT_VOICE_ID;
}

export function fallbackExpertScript(topic: string, lang: "ru" | "en", about = ""): string {
  const subject = cleanExpertScript(topic) || (lang === "en" ? "this topic" : "этой теме");
  const extra = cleanExpertScript(about).slice(0, 160);
  if (lang === "en") {
    return cleanExpertScript(
      [
        `Today I want to talk about ${subject}.`,
        extra ? extra : "Here is the part people usually skip, even though it changes the result.",
        "First, name the real problem in one sentence.",
        "Then show the simple step that actually works.",
        "If this was useful, save the video and try the step today.",
      ].join(" "),
    );
  }
  return cleanExpertScript(
    [
      `Сегодня коротко про ${subject}.`,
      extra ? extra : "Разберём то, что обычно пропускают, хотя именно это меняет результат.",
      "Сначала назови настоящую проблему одной фразой.",
      "Потом покажи простой шаг, который реально работает.",
      "Если было полезно, сохрани ролик и попробуй этот шаг уже сегодня.",
    ].join(" "),
  );
}

export type CaptionCue = { start: number; end: number; text: string };

/** Делит сценарий на короткие реплики и раскладывает их по длительности ролика. */
export function expertCaptionCues(script: string, durationSec: number): CaptionCue[] {
  const clean = cleanExpertScript(script);
  if (!clean || durationSec <= 0) return [];
  const parts = clean
    .split(/(?<=[.!?])\s+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const chunks = parts.length ? parts : [clean];
  const total = chunks.reduce((n, p) => n + Math.max(1, p.length), 0);
  let t = 0;
  return chunks.map((text, i) => {
    const share = Math.max(1, text.length) / total;
    const start = t;
    const end = i === chunks.length - 1 ? durationSec : Math.min(durationSec, t + durationSec * share);
    t = end;
    return { start, end, text };
  });
}

function srtTime(sec: number): string {
  const ms = Math.max(0, Math.round(sec * 1000));
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const milli = ms % 1000;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(milli).padStart(3, "0")}`;
}

export function expertCaptionsSrt(script: string, durationSec: number): string {
  return expertCaptionCues(script, durationSec)
    .map((cue, i) => `${i + 1}\n${srtTime(cue.start)} --> ${srtTime(cue.end)}\n${cue.text}\n`)
    .join("\n");
}

export function isExpertPhotoType(type: string): boolean {
  return (EXPERT_PHOTO_TYPES as readonly string[]).includes(type);
}
