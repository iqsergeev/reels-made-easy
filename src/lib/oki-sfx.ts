/**
 * Короткие звуки голосового режима OKI: «пип-пип» вверх при включении и вниз при завершении.
 * Файлы свои (синтезированы синусом с плавной огибающей), лежат в public/sounds.
 * Играют через отдельный AudioContext, не связанный с озвучкой OKI и номером разговора (epoch),
 * поэтому отбой (cancelOkiVoice) их не обрывает.
 */
import { readAutoplay } from "./oki-voice-client";

export type OkiSfxKind = "start" | "end";

export const OKI_SFX_SRC: Readonly<Record<OkiSfxKind, string>> = {
  start: "/sounds/oki-start.mp3",
  end: "/sounds/oki-end.mp3",
};

/** Длительность стартового звука (файл 0,43 с) плюс небольшой запас: до этого микрофон OKI выключен. */
export const OKI_START_SFX_MS = 460;

let ctx: AudioContext | null = null;
const buffers: Partial<Record<OkiSfxKind, Promise<AudioBuffer | null>>> = {};
/** Когда закончится стартовый звук (performance.now). */
let startSfxUntil = 0;
/** Когда прозвучал конечный звук текущего разговора: второй раз за то же закрытие не играем. */
let endPlayedAt = -1;
let sessionStartedAt = 0;
let endTimer = 0;

/** Один AudioContext для обоих звуков, разблокированный жестом пользователя (надёжнее <audio> на iOS). */
function audioCtx(): AudioContext | null {
  if (ctx) return ctx;
  if (typeof window === "undefined") return null;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    ctx = new Ctor();
  } catch {
    ctx = null;
  }
  return ctx;
}

function loadBuffer(kind: OkiSfxKind): Promise<AudioBuffer | null> {
  const c = audioCtx();
  if (!c) return Promise.resolve(null);
  buffers[kind] ??= fetch(OKI_SFX_SRC[kind])
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error("sfx"))))
    .then((b) => c.decodeAudioData(b))
    .catch(() => null);
  return buffers[kind]!;
}

function playBuffer(kind: OkiSfxKind): boolean {
  const c = audioCtx();
  if (!c) return false;
  void loadBuffer(kind).then((buf) => {
    if (!buf || c.state === "closed") return;
    try {
      const src = c.createBufferSource();
      src.buffer = buf;
      src.connect(c.destination);
      src.start();
    } catch {
      /* звук не критичен */
    }
  });
  return true;
}

/** Запасной путь, если WebAudio недоступен: отдельный элемент <audio>. */
function playElement(kind: OkiSfxKind): void {
  if (typeof Audio === "undefined") return;
  try {
    const el = new Audio(OKI_SFX_SRC[kind]);
    el.setAttribute("playsinline", "");
    void el.play().catch(() => {});
  } catch {
    /* звук не критичен */
  }
}

/** Звук включён в настройках OKI («Звук» в меню панели, тот же переключатель, что озвучка ответов). */
export function okiSfxEnabled(): boolean {
  return readAutoplay();
}

/**
 * Стартовый звук. Вызывать прямо в обработчике нажатия «Включить OKI» (жест пользователя - важно для Safari на iPhone).
 * Заранее готовит и конечный звук, чтобы он сыграл при завершении без задержки.
 */
export function playOkiStartSfx(): void {
  startSfxUntil = 0;
  sessionStartedAt = performance.now();
  endPlayedAt = -1;
  if (endTimer) {
    window.clearTimeout(endTimer);
    endTimer = 0;
  }
  if (!okiSfxEnabled()) return;
  const c = audioCtx();
  if (c) {
    if (c.state === "suspended") void c.resume().catch(() => {});
    playBuffer("start");
    void loadBuffer("end");
  } else {
    playElement("start");
  }
  startSfxUntil = performance.now() + OKI_START_SFX_MS;
}

/** Конечный звук: завершение звонка любым путём. Один раз на закрытие разговора. */
export function playOkiEndSfx(): void {
  if (endPlayedAt >= sessionStartedAt && endPlayedAt >= 0) return;
  endPlayedAt = performance.now();
  if (!okiSfxEnabled()) return;
  if (!playBuffer("end")) playElement("end");
}

/**
 * Разговор закрылся: конечный звук чуть позже, после того как отбой погасил озвучку ответа OKI,
 * чтобы её остановка не съела сигнал. Повторное включение до этого момента отменяет звук.
 */
export function scheduleOkiEndSfx(delayMs = 220): void {
  if (typeof window === "undefined") return;
  if (endTimer) window.clearTimeout(endTimer);
  endTimer = window.setTimeout(() => {
    endTimer = 0;
    playOkiEndSfx();
  }, delayMs);
}

/** Сколько миллисекунд ещё звучит стартовый звук (0 - не звучит). */
export function okiStartSfxRemainingMs(): number {
  return Math.max(0, Math.round(startSfxUntil - performance.now()));
}
