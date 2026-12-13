import { supabase } from "@/integrations/supabase/client";
import { createSpeechAudioCache, OKI_VOICE_AUTOPLAY_KEY, parseAutoplay, speakChunks, spokenText } from "./oki-voice";
import { readStoredOkiVoiceId, resolveOkiVoiceId } from "./oki-voices";
import { okiLatencyFinish, okiLatencyFlush, okiLatencyMark, okiLatencyServer, parseServerTiming } from "./oki-latency";

let audio: HTMLAudioElement | null = null;
let unlocked = false;
/** Беззвучная разблокировка звука (iOS/Safari) сейчас играет: её события «playing» за ответ не считаются. */
let unlockActive = false;
let unlockPromise: Promise<boolean> | null = null;
let unlockToken = 0;
/** Через сколько после готовности озвучки, если звук так и не пошёл, показываем кнопку «Прослушать». */
export const OKI_PLAY_WATCHDOG_MS = 4000;
/** Сколько ждём разблокировку перед воспроизведением, прежде чем отпустить элемент. */
const UNLOCK_SETTLE_MS = 400;
let playWatchdog = 0;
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
/** Номер «разговора»: растёт на каждом отбое. Всё, что стартовало раньше, после отбоя не играет и не отвечает. */
let voiceEpoch = 0;
/** Запросы голоса, которые сейчас в полёте (озвучка, ответ потоком): на отбое обрываются разом. */
const inflight = new Set<AbortController>();

export function getOkiVoiceEpoch(): number {
  return voiceEpoch;
}

/** Контроллер запроса, который оборвётся на отбое. release() - когда запрос закончился. */
export function trackOkiAbort(): { signal: AbortSignal; release: () => void } {
  const ctrl = new AbortController();
  inflight.add(ctrl);
  return { signal: ctrl.signal, release: () => inflight.delete(ctrl) };
}

/** Отбой: обрывает запросы в полёте, гасит очередь фраз и звук, и ничего нового после этого не стартует. */
export function cancelOkiVoice() {
  voiceEpoch += 1;
  for (const c of inflight) {
    try {
      c.abort();
    } catch {
      /* ignore */
    }
  }
  inflight.clear();
  stopOkiSpeech();
}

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
      // Беззвучная разблокировка - не ответ OKI: ни метки, ни снятия кнопки «Прослушать».
      if (unlockActive) return;
      clearPlayWatchdog();
      clearOkiPlayPending();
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

/**
 * iOS Safari: звук можно запустить только после жеста. Вызывать из клика/нажатия.
 * Не блокирует озвучку (1.423): повторные вызовы делят одну попытку, а зависшую разблокировку можно отпустить
 * (cancelOkiUnlock), чтобы она не трогала уже играющий ответ.
 */
export function unlockOkiAudio(): Promise<boolean> {
  const el = getAudio();
  if (!el) return Promise.resolve(false);
  if (unlocked) return Promise.resolve(true);
  if (unlockPromise) return unlockPromise;
  const token = ++unlockToken;
  const run = (async () => {
    try {
      unlockActive = true;
      el.muted = true;
      el.src = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAESsAACJWAAACABAAZGF0YQAAAAA=";
      await el.play();
      if (token === unlockToken) {
        el.pause();
        el.currentTime = 0;
      }
      unlocked = true;
      return true;
    } catch {
      return false;
    } finally {
      if (token === unlockToken) {
        unlockActive = false;
        el.muted = false;
        unlockPromise = null;
      }
    }
  })();
  unlockPromise = run;
  return run;
}

function unlockPending(): boolean {
  return unlockPromise !== null;
}

/** Отпускает зависшую разблокировку: звук ответа не будет приглушён и не будет остановлен её хвостом. */
export function cancelOkiUnlock() {
  unlockToken += 1;
  unlockActive = false;
  unlockPromise = null;
  if (audio) audio.muted = false;
}

/** Ждёт разблокировку недолго; если она зависла (Safari), отпускает её и идёт дальше. */
async function settleUnlock(p: Promise<boolean>): Promise<void> {
  if (unlocked || !unlockPending()) return;
  await Promise.race([p, new Promise<void>((resolve) => setTimeout(resolve, UNLOCK_SETTLE_MS))]);
  if (!unlocked && unlockPending()) cancelOkiUnlock();
}

export function readAutoplay(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return parseAutoplay(window.localStorage.getItem(OKI_VOICE_AUTOPLAY_KEY));
  } catch {
    return false;
  }
}

/**
 * Голосовой разговор: если человек сам не выключал озвучку (значения нет), OKI отвечает вслух.
 * Иначе голосовой разговор без звука выглядит как «OKI молчит». Текстовый чат по-прежнему молчит, пока озвучку не включат.
 */
export function readVoiceAutoplay(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.localStorage.getItem(OKI_VOICE_AUTOPLAY_KEY);
    return raw == null || raw === "" ? true : parseAutoplay(raw);
  } catch {
    return true;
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
  | { ok: false; error: "unauthorized" | "limit" | "unavailable" | "empty" | "playback" | "subscription" };

/** Статус голоса для панели разговора (1.419): запасных голосов нет - при сбое честно пишем, что голос недоступен. */
export type OkiVoiceNotice = "unavailable" | "subscription" | "noSpeech" | null;
let voiceNotice: OkiVoiceNotice = null;
const noticeListeners = new Set<(n: OkiVoiceNotice) => void>();
export function getOkiVoiceNotice(): OkiVoiceNotice {
  return voiceNotice;
}
export function setOkiVoiceNotice(n: OkiVoiceNotice) {
  if (voiceNotice === n) return;
  voiceNotice = n;
  for (const fn of noticeListeners) fn(n);
}
export function subscribeOkiVoiceNotice(fn: (n: OkiVoiceNotice) => void): () => void {
  noticeListeners.add(fn);
  return () => {
    noticeListeners.delete(fn);
  };
}

/** Озвучка готова, но звук не пошёл за ~4 с: панель показывает «Прослушать». Хранится текст, а не звук. */
let playPending: string | null = null;
const pendingListeners = new Set<(text: string | null) => void>();
export function getOkiPlayPending(): string | null {
  return playPending;
}
export function subscribeOkiPlayPending(fn: (text: string | null) => void): () => void {
  pendingListeners.add(fn);
  return () => {
    pendingListeners.delete(fn);
  };
}
function setOkiPlayPending(text: string | null) {
  if (playPending === text) return;
  playPending = text;
  for (const fn of pendingListeners) fn(text);
}
export function clearOkiPlayPending() {
  setOkiPlayPending(null);
}
function clearPlayWatchdog() {
  if (playWatchdog) {
    window.clearTimeout(playWatchdog);
    playWatchdog = 0;
  }
}
/** Нажатие «Прослушать» (жест пользователя): сбрасывает зависшее воспроизведение и озвучивает ответ заново. */
export function playPendingOkiSpeech(): Promise<SpeakResult> {
  const text = playPending;
  clearOkiPlayPending();
  clearPlayWatchdog();
  if (!text) return Promise.resolve({ ok: true });
  // Разблокировка запускается сразу, внутри жеста.
  void unlockOkiAudio();
  stopOkiSpeech();
  return speakOkiText(text, undefined, { epoch: voiceEpoch });
}

async function fetchOkiSpeech(
  text: string,
  voiceId: string,
  epoch: number,
  tracks: Array<{ release: () => void }>,
): Promise<Response | SpeakResult> {
  const headers = await authHeaders();
  if (epoch !== voiceEpoch) return { ok: false, error: "empty" };
  let res: Response;
  okiLatencyMark("tts_sent");
  // Контроллер живёт, пока играет ответ: отбой обрывает и ожидание заголовков, и чтение тела потока.
  const track = trackOkiAbort();
  tracks.push(track);
  try {
    res = await fetch("/api/oki-speech", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify({ text, voiceId }),
      signal: track.signal,
    });
  } catch {
    return { ok: false, error: "unavailable" };
  }
  okiLatencyServer(Object.fromEntries(Object.entries(parseServerTiming(res.headers.get("Server-Timing"))).map(([k, v]) => [`tts_${k}`, v])));
  if (res.status === 401) return { ok: false, error: "unauthorized" };
  if (res.status === 429) return { ok: false, error: "limit" };
  if (res.status === 402) return { ok: false, error: "subscription" };
  if (!res.ok) return { ok: false, error: "unavailable" };
  return res;
}

function canUseMediaSource(ctype: string): boolean {
  if (typeof MediaSource === "undefined" || typeof MediaSource.isTypeSupported !== "function") return false;
  // 1.424: потоковая подача через MediaSource годится только для MP3. Голос leo приходит как WAV: в буфер audio/mpeg
  // он не принимается, и в Chrome play() не отвечал совсем (ответ OKI молчал). WAV и прочее идут через обычный Blob.
  if (!/mpe?g|mp3/i.test(ctype || "audio/mpeg")) return false;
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
  let buf: ArrayBuffer;
  try {
    buf = await res.arrayBuffer();
  } catch {
    // Поток оборван (отбой) - не ошибка; иначе озвучка не получилась.
    return gen !== playGen ? { ok: true } : { ok: false, error: "unavailable" };
  }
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
export async function speakOkiText(text: string, voiceId?: string, opts?: { epoch?: number }): Promise<SpeakResult> {
  const res = await speakOkiTextRaw(text, voiceId, opts);
  if (res.ok) setOkiVoiceNotice(null);
  else if (res.error === "unavailable" || res.error === "subscription") setOkiVoiceNotice(res.error);
  return res;
}

async function speakOkiTextRaw(text: string, voiceId?: string, opts?: { epoch?: number }): Promise<SpeakResult> {
  // Вызов из запроса, начатого до отбоя (ответ потоком, фоновая озвучка), после отбоя не стартует.
  const epoch = opts?.epoch ?? voiceEpoch;
  if (epoch !== voiceEpoch) return { ok: true };
  const tracks: Array<{ release: () => void }> = [];
  const chunks = speakChunks(text);
  const voice = resolveOkiVoiceId(voiceId ?? readStoredOkiVoiceId());
  const fullSpoken = spokenText(text);
  let announced = false;
  if (chunks.length === 0) return { ok: false, error: "empty" };
  const el = getAudio();
  if (!el) return { ok: false, error: "playback" };
  // 1.423: разблокировку звука не ждём - запрос озвучки уходит сразу. Если разблокировка зависла, перед
  // воспроизведением она отпускается (settleUnlock), а звук, который так и не пошёл, ловит сторож ниже.
  const unlockP = unlockOkiAudio();
  const gen = ++playGen;
  const prevEnded = endedHandler;
  // «ended» наружу - только когда доиграли все фразы.
  endedHandler = null;

  const load = (chunk: string): Promise<Response | SpeakResult | ArrayBuffer> => {
    const hit = speechCache.get(`${voice}:${chunk}`);
    return hit ? Promise.resolve(hit) : fetchOkiSpeech(chunk, voice, epoch, tracks);
  };
  let prefetch: Promise<Response | SpeakResult | ArrayBuffer> | null = null;
  let last: SpeakResult = { ok: true };
  try {
    for (let i = 0; i < chunks.length; i++) {
      if (gen !== playGen || epoch !== voiceEpoch) return { ok: true };
      const incoming = prefetch ?? load(chunks[i]!);
      prefetch = i + 1 < chunks.length ? load(chunks[i + 1]!) : null;
      const res = await incoming;
      if (gen !== playGen || epoch !== voiceEpoch) return { ok: true };
      if (i === 0 && (res instanceof Response || res instanceof ArrayBuffer)) {
        okiLatencyMark("tts_ready");
        // Озвучка готова. Если звук не пошёл за ~4 с (Safari держит play() до жеста), показываем «Прослушать».
        clearPlayWatchdog();
        playWatchdog = window.setTimeout(() => {
          playWatchdog = 0;
          if (gen !== playGen || epoch !== voiceEpoch) return;
          setOkiPlayPending(fullSpoken);
          okiLatencyFlush("stuck");
        }, OKI_PLAY_WATCHDOG_MS);
        await settleUnlock(unlockP);
        if (gen !== playGen || epoch !== voiceEpoch) return { ok: true };
        okiLatencyMark("play_called");
      }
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
    for (const t of tracks) t.release();
    if (!last.ok && gen === playGen) {
      clearPlayWatchdog();
      clearOkiPlayPending();
    }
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
    if (gen !== playGen) return { ok: true };
    return playViaBlob(cloned, gen, cacheKey);
  }
  return playViaBlob(res, gen, cacheKey);
}

export function stopOkiSpeech() {
  playGen += 1;
  clearPlayWatchdog();
  clearOkiPlayPending();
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
