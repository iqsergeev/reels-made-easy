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

/** Короткие реплики, которые имеют смысл сами по себе. */
const SHORT_OK = new Set(["да", "нет", "ок", "окей", "оки", "стоп", "хорошо", "ага", "давай", "дальше", "ещё", "еще"]);
/** Междометия и обрывки: распознаватель выдаёт их на вдохе, щелчке или эхе. */
const FRAGMENTS = new Set(["а", "э", "эм", "м", "мм", "ну", "ак", "ах", "ох", "ой", "угу", "ы", "и", "о", "у", "в", "с", "к"]);

/** Пустая, из одной-двух букв или междометие - не реплика: ничего не отправляем и ничего не делаем. */
export function isUsableUtterance(text: string): boolean {
  const words = text
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^a-zа-я0-9\s]+/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return false;
  const letters = words.join("").length;
  if (words.length === 1) {
    const w = words[0]!;
    if (SHORT_OK.has(w.replace(/е/g, "ё")) || SHORT_OK.has(w)) return true;
    if (FRAGMENTS.has(w)) return false;
    return letters >= 4;
  }
  return words.some((w) => !FRAGMENTS.has(w)) && letters >= 3;
}

/**
 * Поправки слов, которые распознаватель слышит неверно: имя помощника, название сервиса, рилсы, хук, автопостинг.
 * Консервативно: «окей» по-настоящему правим только в начале реплики или после приветствия.
 */
export function correctOkiTranscript(raw: string): string {
  let t = raw;
  const W = "(?<![\\p{L}\\p{N}])";
  const E = "(?![\\p{L}\\p{N}])";
  const re = (src: string) => new RegExp(src, "giu");
  // xReels: «Fix Rills», «Wixrills», «Викс Рилс», «икс рилс».
  t = t.replace(re(`${W}(?:fix|wix|vix|x|икс|викс|вике|экс|эх)[\\s-]*(?:rills?|reels?|рилс\\p{L}*|релс\\p{L}*|рэлс\\p{L}*)${E}`), "xReels");
  t = t.replace(re(`${W}(?:xreels|ex\\s?reels)${E}`), "xReels");
  t = t.replace(re(`${W}рел(с\\p{L}*)`), (_m, rest: string) => `рил${rest}`);
  t = t.replace(re(`${W}хок${E}`), "хук");
  t = t.replace(re(`${W}автопа?стин[гк]?${E}`), "автопостинг");
  t = t.replace(re(`${W}автостин[гк]${E}`), "автопостинг");
  // Имя помощника: в начале реплики и после приветствия.
  const name = "(?:аки|акки|окки|оке|окей|о['’]?кей|оки|ока|океи|окий|кит)";
  t = t.replace(new RegExp(`^(\\s*)${name}(?=[,.!?\\s]|$)`, "iu"), "$1Оки");
  t = t.replace(
    new RegExp(`((?:^|[.!?]\\s*)(?:привет|эй|слушай|слышишь|ну|так|ладно|хорошо)[,\\s]+)${name}(?=[,.!?\\s]|$)`, "iu"),
    "$1Оки",
  );
  return t;
}
