/**
 * Локальный голос OKI (свой сервер озвучки и распознавания) и переключатель провайдера.
 * Чистые функции без сети: выбор провайдера, соответствие голосов, предохранитель от сбоев.
 */
import { OKI_VOICES, resolveOkiVoiceId } from "./oki-voices";

export type OkiVoiceProvider = "local" | "eleven" | "auto";

/** OKI_VOICE_PROVIDER: local | eleven | auto. Всё прочее - auto (сначала локальный, потом облачный). */
export function parseOkiVoiceProvider(raw: string | null | undefined): OkiVoiceProvider {
  const v = (raw ?? "").trim().toLowerCase();
  return v === "local" || v === "eleven" ? v : "auto";
}

/** Сколько ждём первого байта озвучки у локального сервера, прежде чем уйти на запасной. */
export const LOCAL_TTS_FIRST_BYTE_MS = 3000;
/** Распознавание целиком (до 30 секунд речи). */
export const LOCAL_STT_TIMEOUT_MS = 10_000;
/** Сколько сбоев подряд размыкают предохранитель и на сколько. */
export const LOCAL_BREAKER_FAILS = 3;
export const LOCAL_BREAKER_OPEN_MS = 60_000;

/** Каждый из 6 голосов OKI - свой диктор локального движка. */
export const OKI_LOCAL_SPEAKERS: Readonly<Record<string, string>> = {
  [OKI_VOICES[0]!.id]: "ru_alexandr",
  [OKI_VOICES[1]!.id]: "ru_eduard",
  [OKI_VOICES[2]!.id]: "ru_marat",
  [OKI_VOICES[3]!.id]: "ru_igor",
  [OKI_VOICES[4]!.id]: "ru_ekaterina",
  [OKI_VOICES[5]!.id]: "ru_albina",
};

export function localSpeakerFor(voiceId: string | null | undefined): string {
  return OKI_LOCAL_SPEAKERS[resolveOkiVoiceId(voiceId)] ?? "ru_eduard";
}

/** Адрес сервера: только https (или http на localhost для проверки), без хвостового слэша. */
export function normalizeLocalVoiceUrl(raw: string | null | undefined): string | null {
  const v = (raw ?? "").trim().replace(/\/+$/, "");
  if (!v) return null;
  try {
    const u = new URL(v);
    if (u.protocol === "https:") return v;
    if (u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1")) return v;
  } catch {
    return null;
  }
  return null;
}

export type Breaker = { allow(now?: number): boolean; ok(): void; fail(now?: number): void };

/** Простой предохранитель: после N сбоев подряд локальный сервер пропускается на время. */
export function createBreaker(fails = LOCAL_BREAKER_FAILS, openMs = LOCAL_BREAKER_OPEN_MS): Breaker {
  let count = 0;
  let openUntil = 0;
  return {
    allow(now = Date.now()) {
      return now >= openUntil;
    },
    ok() {
      count = 0;
      openUntil = 0;
    },
    fail(now = Date.now()) {
      count += 1;
      if (count >= fails) {
        openUntil = now + openMs;
        count = 0;
      }
    },
  };
}
