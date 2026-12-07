/**
 * Настройки голоса OKI и чистый текст для озвучки.
 * Идентификатор по умолчанию и модель хранятся здесь; список голосов - в oki-voices.ts.
 */
import { OKI_DEFAULT_VOICE_ID } from "./oki-voices";

export { OKI_DEFAULT_VOICE_ID };
/** Голос, если у человека нет своего выбора. Совпадает с Adam из черновика нового голоса. */
export const OKI_VOICE_ID = OKI_DEFAULT_VOICE_ID;
/** По умолчанию Adam: энергичный чёткий мужской голос. Русский через Flash v2.5. */
export const OKI_VOICE_LABEL = "Adam";
export const OKI_TTS_MODEL = "eleven_flash_v2_5";
/** 4 - минимальная задержка первого байта у потоковой озвучки. */
export const OKI_TTS_STREAM_LATENCY = 4;
export const OKI_STT_MODEL = "scribe_v2";
export const OKI_TTS_LANGUAGE = "ru";

/** Символов озвучки на человека в сутки. Общий месячный лимит аккаунта по-прежнему проверяется на сервере. */
export const OKI_TTS_DAILY_CHAR_CAP = 4000;
/** Распознаваний на человека в сутки. */
export const OKI_STT_DAILY_CALL_CAP = 40;
export const OKI_TTS_TEXT_MAX = 2000;
export const OKI_STT_AUDIO_MAX_BYTES = 1_500_000;
export const OKI_STT_MAX_SECONDS = 30;

export const OKI_VOICE_AUTOPLAY_KEY = "xreels-oki-voice-autoplay";

export type OkiVoiceStatus = {
  available: boolean;
};

/** Текст для озвучки: убираем разметку ссылок кабинета и лишние знаки. */
export function spokenText(raw: string): string {
  return raw
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[`*_#]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseAutoplay(raw: string | null | undefined): boolean {
  return raw === "1" || raw === "true";
}

/** Лимит озвучки в голосовом режиме: короткий ответ, чтобы первая фраза началась быстрее. */
export const OKI_VOICE_REPLY_MAX = 420;
const NEXT_CHUNK_MAX = 280;

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?…])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Режет текст на фразы для озвучки: первая фраза отдельно,
 * дальше группы до ~280 символов. Так можно начать играть, не дожидаясь всей дорожки.
 */
export function speakChunks(raw: string, cap = OKI_TTS_TEXT_MAX): string[] {
  const text = spokenText(raw).slice(0, cap);
  if (!text) return [];
  const parts = splitSentences(text);
  if (parts.length <= 1) return [text];
  const chunks: string[] = [];
  // Первая фраза всегда отдельно: её можно озвучить и начать играть сразу.
  chunks.push(parts[0]!);
  let buf = "";
  for (let i = 1; i < parts.length; i++) {
    const part = parts[i]!;
    if (!buf) buf = part;
    else if (`${buf} ${part}`.length <= NEXT_CHUNK_MAX) buf = `${buf} ${part}`;
    else {
      chunks.push(buf);
      buf = part;
    }
  }
  if (buf) chunks.push(buf);
  return chunks;
}

/** Первая законченная фраза из накопившегося текста ответа, либо null, если её ещё нет. */
export function firstReadySentence(buffer: string): string | null {
  const t = spokenText(buffer);
  const m = t.match(/^.{2,}?[.!?…](?=\s|$)/u);
  const s = m?.[0]?.trim() ?? "";
  return s.length >= 3 ? s : null;
}

/** Короткий текст для голосового режима: обрезка по границе предложения. */
export function capVoiceReply(raw: string, cap = OKI_VOICE_REPLY_MAX): string {
  const text = spokenText(raw);
  if (text.length <= cap) return raw.trim();
  const cut = text.slice(0, cap + 1);
  const m = cut.match(/^[\s\S]{3,}[.!?…]/);
  return (m ? m[0].trim() : text.slice(0, cap).trim());
}

/** Решение по суточному лимиту: админ не упирается в персональную квоту; повтор той же реплики не списывается. */
export type DailyVoiceDecision = "ok" | "limit" | "replay";

export function allowDailyVoiceUse(opts: {
  admin: boolean;
  used: number;
  add: number;
  cap: number;
  alreadyCharged?: boolean;
}): DailyVoiceDecision {
  if (opts.alreadyCharged) return "replay";
  if (opts.admin) return "ok";
  if (opts.used + opts.add > opts.cap) return "limit";
  return "ok";
}

/** Кэш аудио одной и той же реплики, чтобы повтор не ходил на сервер и не тратил лимит. */
export function createSpeechAudioCache(max = 10) {
  const map = new Map<string, ArrayBuffer>();
  return {
    get(text: string): ArrayBuffer | null {
      const hit = map.get(text);
      if (!hit) return null;
      map.delete(text);
      map.set(text, hit);
      return hit;
    },
    set(text: string, buf: ArrayBuffer) {
      if (map.has(text)) map.delete(text);
      map.set(text, buf);
      while (map.size > max) {
        const first = map.keys().next().value;
        if (first === undefined) break;
        map.delete(first);
      }
    },
    size() {
      return map.size;
    },
    clear() {
      map.clear();
    },
  };
}
