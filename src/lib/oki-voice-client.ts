import { supabase } from "@/integrations/supabase/client";
import { createSpeechAudioCache, OKI_VOICE_AUTOPLAY_KEY, parseAutoplay, speakChunks, spokenText } from "./oki-voice";
import { readStoredOkiVoiceId, resolveOkiVoiceId } from "./oki-voices";
import { okiLatencyFinish, okiLatencyMark, okiLatencyServer, parseServerTiming } from "./oki-latency";

let audio: HTMLAudioElement | null = null;
let unlocked = false;
let currentUrl: string | null = null;
let playGen = 0;
let forceNextAuto = false;
let endedHandler: (() => void) | null = null;
/** Токен ответа, который уже озвучивается потоком первой фразы - кнопка «прослушать» его не дублирует. */
let handledAutoplayToken: string | null = null;
/** Аудио уже озвученных фраз: повтор не ходит на сервер и не тратит лимит. */
const speechCache = createSpeechAudioCache(20);
/** Между фразами одного ответа «ended» наружу не шлём, чтобы панель голоса не мигала. */
let suppressEndedEmit = false;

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

/** Не сбрасывает флаг: чтобы отправить вопрос как голосовой, не отбирая автоозвучку у кнопки. */
export function isPendingOkiVoiceTurn(): boolean {
  return forceNextAuto;
}

export function markOkiAutoplayToken(token: string) {
  handledAutoplayToken = token;
}

export function wasOkiAutoplayHandled(token: string | undefined): boolean {
  return Boolean(token && handledAutoplayToken === token);
}

export function onOkiSpeechEnded(fn: (() => void) | null) {
  endedHandler = fn;
}

function getAudio(): HTMLAudioElement | null {
  if (typeof window === "undefined") return null;
  if (!audio) {
    audio = new Audio();
    audio.preload = "auto";
    audio.addEventListener("playing", () => {
      okiLatencyMark("playback_started");
      okiLatencyFinish();
    });
    audio.addEventListener("ended", () => {
      if (!suppressEndedEmit) emitSpeech(false);
      endedHandler?.();
    });
    audio.addEventListener("pause", () => {
      if (audio && audio.currentTime > 0 && audio.currentTime >= (audio.duration || 0) - 0.05) {
        if (!suppressEndedEmit) emitSpeech(false);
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

const autoplayListeners = new Set<() => void>();

export function writeAutoplay(on: boolean) {
  try {
    window.localStorage.setItem(OKI_VOICE_AUTOPLAY_KEY, on ? "1" : "0");
  } catch {
    /* приватный режим */
  }
  for (const fn of autoplayListeners) fn();
}

/** Подписка на смену «Озвучивать ответы OKI», чтобы кнопки в панели и в настройках не расходились. */
export function subscribeAutoplay(fn: () => void) {
  autoplayListeners.add(fn);
  return () => {
    autoplayListeners.delete(fn);
  };
}

export async function authHeaders(): Promise<HeadersInit> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export type SpeakResult =
  | { ok: true }
  | { ok: false; error: "unauthorized" | "limit" | "unavailable" | "empty" | "playback" };

async function fetchOkiSpeech(text: string, voiceId: string): Promise<Response | SpeakResult> {
  const headers = await authHeaders();
  let res: Response;
  okiLatencyMark("tts_sent");
  try {
    res = await fetch("/api/oki-speech", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify({ text, voiceId }),
    });
  } catch {
    return { ok: false, error: "unavailable" };
  }
  okiLatencyServer(Object.fromEntries(Object.entries(parseServerTiming(res.headers.get("Server-Timing"))).map(([k, v]) => [`tts_${k}`, v])));
  if (res.status === 401) return { ok: false, error: "unauthorized" };
  if (res.status === 429) return { ok: false, error: "limit" };
  if (!res.ok) return { ok: false, error: "unavailable" };
  return res;
}

function canUseMediaSource(ctype: string): boolean {
  if (typeof MediaSource === "undefined" || typeof MediaSource.isTypeSupported !== "function") return false;
  if (MediaSource.isTypeSupported("audio/mpeg")) return true;
  return Boolean(ctype && MediaSource.isTypeSupported(ctype));
}

async function playViaMediaSource(res: Response, gen: number): Promise<boolean> {
  const el = getAudio();
  const body = res.body;
  const ctype = res.headers.get("Content-Type") || "audio/mpeg";
  if (!el || !body || !canUseMediaSource(ctype)) return false;
  const mime = MediaSource.isTypeSupported("audio/mpeg") ? "audio/mpeg" : ctype;
  const ms = new MediaSource();
  const url = URL.createObjectURL(ms);
  if (currentUrl) URL.revokeObjectURL(currentUrl);
  currentUrl = url;
  el.src = url;
  try {
    await new Promise<void>((resolve, reject) => {
      const t = window.setTimeout(() => reject(new Error("ms")), 2000);
      ms.addEventListener(
        "sourceopen",
        () => {
          window.clearTimeout(t);
          resolve();
        },
        { once: true },
      );
    });
  } catch {
    return false;
  }
  if (gen !== playGen) return true;
  let sb: SourceBuffer;
  try {
    sb = ms.addSourceBuffer(mime);
  } catch {
    return false;
  }
  const reader = body.getReader();
  const queue: Uint8Array[] = [];
  let readingDone = false;
  let started = false;

  const pump = () => {
    if (sb.updating || queue.length === 0) return;
    const next = queue.shift();
    if (!next) return;
    try {
      sb.appendBuffer(next as BufferSource);
    } catch {
      /* браузер не принял кусок */
    }
  };
  sb.addEventListener("updateend", () => {
    if (gen !== playGen) return;
    if (queue.length) pump();
    else if (readingDone && ms.readyState === "open") {
      try {
        ms.endOfStream();
      } catch {
        /* already ended */
      }
    }
  });

  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (gen !== playGen) {
        try {
          await reader.cancel();
        } catch {
          /* ignore */
        }
        return true;
      }
      if (done) {
        readingDone = true;
        if (!sb.updating && queue.length === 0 && ms.readyState === "open") {
          try {
            ms.endOfStream();
          } catch {
            /* ignore */
          }
        }
        break;
      }
      if (value && value.byteLength) {
        okiLatencyMark("tts_first_byte");
        const copy = new Uint8Array(value.byteLength);
        copy.set(value);
        queue.push(copy);
        pump();
        if (!started) {
          started = true;
          try {
            await el.play();
          } catch {
            return false;
          }
        }
      }
    }
  } catch {
    return started;
  }
  return started;
}

async function playViaBlob(res: Response, gen: number, cacheKey?: string): Promise<SpeakResult> {
  const buf = await res.arrayBuffer();
  okiLatencyMark("tts_first_byte");
  if (gen !== playGen) return { ok: true };
  if (buf.byteLength === 0) return { ok: false, error: "empty" };
  if (cacheKey) speechCache.set(cacheKey, buf);
  return playBuffer(buf, res.headers.get("Content-Type") || "audio/mpeg", gen);
}

async function playBuffer(buf: ArrayBuffer, contentType: string, gen: number): Promise<SpeakResult> {
  const el = getAudio();
  if (!el) return { ok: false, error: "playback" };
  if (gen !== playGen) return { ok: true };
  if (currentUrl) URL.revokeObjectURL(currentUrl);
  const url = URL.createObjectURL(new Blob([buf], { type: contentType }));
  currentUrl = url;
  el.src = url;
  try {
    await el.play();
    return { ok: true };
  } catch {
    return { ok: false, error: "playback" };
  }
}

function waitChunkEnded(gen: number): Promise<void> {
  const el = getAudio();
  if (!el) return Promise.resolve();
  if (el.paused && (el.ended || el.currentTime === 0) && !el.src) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      el.removeEventListener("ended", done);
      resolve();
    };
    el.addEventListener("ended", done);
    const poll = window.setInterval(() => {
      if (gen !== playGen || el.ended) {
        window.clearInterval(poll);
        el.removeEventListener("ended", done);
        resolve();
      }
    }, 200);
  });
}

/** Озвучивает текст через сервер. Предыдущее воспроизведение останавливается. */
export async function speakOkiText(text: string, voiceId?: string): Promise<SpeakResult> {
  const chunks = speakChunks(text);
  const voice = resolveOkiVoiceId(voiceId ?? readStoredOkiVoiceId());
  const fullSpoken = spokenText(text);
  let announced = false;
  if (chunks.length === 0) return { ok: false, error: "empty" };
  const el = getAudio();
  if (!el) return { ok: false, error: "playback" };
  await unlockOkiAudio();
  const gen = ++playGen;
  const prevEnded = endedHandler;
  // «ended» наружу - только когда доиграли все фразы.
  endedHandler = null;

  const load = (chunk: string): Promise<Response | SpeakResult | ArrayBuffer> => {
    const hit = speechCache.get(`${voice}:${chunk}`);
    return hit ? Promise.resolve(hit) : fetchOkiSpeech(chunk, voice);
  };
  let prefetch: Promise<Response | SpeakResult | ArrayBuffer> | null = null;
  let last: SpeakResult = { ok: true };
  try {
    for (let i = 0; i < chunks.length; i++) {
      if (gen !== playGen) return { ok: true };
      const incoming = prefetch ?? load(chunks[i]!);
      prefetch = i + 1 < chunks.length ? load(chunks[i + 1]!) : null;
      const res = await incoming;
      if (gen !== playGen) return { ok: true };
      suppressEndedEmit = i + 1 < chunks.length;
      if (res instanceof ArrayBuffer) {
        const played = await playBuffer(res, "audio/mpeg", gen);
        if (played.ok && !announced && gen === playGen) {
          announced = true;
          emitSpeech(true, fullSpoken);
        }
        if (!played.ok) {
          last = played;
          break;
        }
        if (i + 1 < chunks.length) await waitChunkEnded(gen);
        continue;
      }
      if (!(res instanceof Response)) {
        last = res;
        if (!res.ok) break;
        continue;
      }
      const played = await playChunk(res, gen, `${voice}:${chunks[i]!}`);
      if (played.ok && !announced && gen === playGen) {
        announced = true;
        emitSpeech(true, fullSpoken);
      }
      if (!played.ok) {
        last = played;
        break;
      }
      if (i + 1 < chunks.length) await waitChunkEnded(gen);
    }
  } finally {
    suppressEndedEmit = false;
    if (!last.ok && gen === playGen) emitSpeech(false);
    endedHandler = prevEnded;
    if (gen === playGen) prevEnded?.();
  }
  return last;
}

async function playChunk(res: Response, gen: number, cacheKey: string): Promise<SpeakResult> {
  if (canUseMediaSource(res.headers.get("Content-Type") || "audio/mpeg") && res.body) {
    const cloned = res.clone();
    const streamed = await playViaMediaSource(res, gen);
    if (streamed) {
      // Копия потока целиком - в кэш, чтобы повтор той же фразы не тратил лимит.
      void cloned
        .arrayBuffer()
        .then((buf) => {
          if (buf.byteLength) speechCache.set(cacheKey, buf);
        })
        .catch(() => {});
      return { ok: true };
    }
    return playViaBlob(cloned, gen, cacheKey);
  }
  return playViaBlob(res, gen, cacheKey);
}

export function stopOkiSpeech() {
  playGen += 1;
  suppressEndedEmit = false;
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
