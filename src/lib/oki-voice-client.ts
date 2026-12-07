import { supabase } from "@/integrations/supabase/client";
import { OKI_VOICE_AUTOPLAY_KEY, parseAutoplay, spokenText } from "./oki-voice";
import { readStoredOkiVoiceId, resolveOkiVoiceId } from "./oki-voices";

let audio: HTMLAudioElement | null = null;
let unlocked = false;
let currentUrl: string | null = null;
let playGen = 0;
let forceNextAuto = false;
let endedHandler: (() => void) | null = null;

type SpeechEvent = { playing: boolean; text: string };
const speechListeners = new Set<(e: SpeechEvent) => void>();
let lastSpoken = "";

export function subscribeOkiSpeech(fn: (e: SpeechEvent) => void): () => void {
  speechListeners.add(fn);
  return () => {
    speechListeners.delete(fn);
  };
}

function emitSpeech(playing: boolean, text = lastSpoken) {
  if (playing && text) lastSpoken = text;
  if (!playing) lastSpoken = "";
  for (const fn of speechListeners) fn({ playing, text: playing ? text : "" });
}

export function getOkiAudioElement(): HTMLAudioElement | null {
  return getAudio();
}

export function forceNextOkiAutoplay() {
  forceNextAuto = true;
}

export function takeForceNextOkiAutoplay(): boolean {
  const v = forceNextAuto;
  forceNextAuto = false;
  return v;
}

export function onOkiSpeechEnded(fn: (() => void) | null) {
  endedHandler = fn;
}


function getAudio(): HTMLAudioElement | null {
  if (typeof window === "undefined") return null;
  if (!audio) {
    audio = new Audio();
    audio.preload = "auto";
    audio.addEventListener("ended", () => {
      emitSpeech(false);
      endedHandler?.();
    });
    audio.addEventListener("pause", () => {
      if (audio && audio.currentTime > 0 && audio.currentTime >= (audio.duration || 0) - 0.05) {
        emitSpeech(false);
        endedHandler?.();
      }
    });
  }
  return audio;
}

/** iOS Safari: звук можно запустить только после жеста. Вызывать из клика/нажатия. */
export async function unlockOkiAudio(): Promise<boolean> {
  const el = getAudio();
  if (!el) return false;
  if (unlocked) return true;
  try {
    el.muted = true;
    el.src = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAESsAACJWAAACABAAZGF0YQAAAAA=";
    await el.play();
    el.pause();
    el.currentTime = 0;
    el.muted = false;
    unlocked = true;
    return true;
  } catch {
    el.muted = false;
    return false;
  }
}

export function readAutoplay(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return parseAutoplay(window.localStorage.getItem(OKI_VOICE_AUTOPLAY_KEY));
  } catch {
    return false;
  }
}

export function writeAutoplay(on: boolean) {
  try {
    window.localStorage.setItem(OKI_VOICE_AUTOPLAY_KEY, on ? "1" : "0");
  } catch {
    /* приватный режим */
  }
}

export async function authHeaders(): Promise<HeadersInit> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export type SpeakResult =
  | { ok: true }
  | { ok: false; error: "unauthorized" | "limit" | "unavailable" | "empty" | "playback" };

/** Озвучивает текст через сервер. Предыдущее воспроизведение останавливается. */
export async function speakOkiText(text: string, voiceId?: string): Promise<SpeakResult> {
  const spoken = spokenText(text);
  if (!spoken) return { ok: false, error: "empty" };
  const el = getAudio();
  if (!el) return { ok: false, error: "playback" };
  await unlockOkiAudio();
  const gen = ++playGen;
  const headers = await authHeaders();
  let res: Response;
  try {
    res = await fetch("/api/oki-speech", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify({ text: spoken, voiceId: resolveOkiVoiceId(voiceId ?? readStoredOkiVoiceId()) }),
    });
  } catch {
    return { ok: false, error: "unavailable" };
  }
  if (gen !== playGen) return { ok: true };
  if (res.status === 401) return { ok: false, error: "unauthorized" };
  if (res.status === 429) return { ok: false, error: "limit" };
  if (!res.ok) return { ok: false, error: "unavailable" };
  const buf = await res.arrayBuffer();
  if (gen !== playGen) return { ok: true };
  if (buf.byteLength === 0) return { ok: false, error: "empty" };
  if (currentUrl) URL.revokeObjectURL(currentUrl);
  const url = URL.createObjectURL(new Blob([buf], { type: res.headers.get("Content-Type") || "audio/mpeg" }));
  currentUrl = url;
  el.src = url;
  try {
    await el.play();
    emitSpeech(true, spoken);
    return { ok: true };
  } catch {
    emitSpeech(false);
    return { ok: false, error: "playback" };
  }
}

export function stopOkiSpeech() {
  playGen += 1;
  emitSpeech(false);
  const el = getAudio();
  if (!el) return;
  try {
    el.pause();
    el.removeAttribute("src");
    el.load();
  } catch {
    /* ignore */
  }
  if (currentUrl) {
    URL.revokeObjectURL(currentUrl);
    currentUrl = null;
  }
}

export function isOkiSpeechPlaying(): boolean {
  return Boolean(audio && !audio.paused && !audio.ended);
}
