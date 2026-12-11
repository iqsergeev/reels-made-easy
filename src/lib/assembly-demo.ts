/** Тайминги и счётчики анимации сборки на лендинге. */

export const HOOK_COUNT = 30;
export const BACKING_COUNT = 30;
export const TOTAL_REELS = HOOK_COUNT * BACKING_COUNT;

/** Длина полного цикла, секунды: сборка всех пар плюс короткая пауза в финале. */
export const LOOP_DURATION_SEC = 110.9;

export const FLOW = {
  /** Когда хуки и подложки начинают лететь в машину. */
  intakeStart: 0.55,
  /** Сколько секунд одна карточка летит до машины. */
  intakeDuration: 1.05,
  /** Когда выходит первый готовый рилс. */
  outputStart: 0.55,
  /** Пауза между появлением соседних готовых рилсов. */
  outputStep: 0.12,
  /** Длительность вылета и посадки одного рилса. */
  outputDuration: 0.105,
} as const;

/** Хвост после последней посадки, чтобы зритель успел увидеть финал. */
export const LOOP_TAIL_PAUSE_SEC = 2.4;

export const MOBILE_MAX_WIDTH_PX = 900;
export const DESKTOP_SCENE = { width: 1600, height: 714 } as const;
export const MOBILE_SCENE = { width: 720, height: 1210 } as const;
export const FRAME_INTERVAL_MS = 32;

export function processDuration(total: number = TOTAL_REELS): number {
  if (total <= 0) return 0;
  return FLOW.outputStart + (total - 1) * FLOW.outputStep + FLOW.outputDuration;
}

export function loopDuration(_total: number = TOTAL_REELS): number {
  return LOOP_DURATION_SEC;
}

export function reelStart(index: number): number {
  return FLOW.outputStart + index * FLOW.outputStep;
}

/** Сколько готовых рилсов уже «приземлилось» к моменту t. */
export function readyCount(t: number, total: number = TOTAL_REELS): number {
  if (total <= 0) return 0;
  const landed = Math.floor((t - FLOW.outputStart - FLOW.outputDuration + 1e-9) / FLOW.outputStep) + 1;
  return Math.max(0, Math.min(total, landed));
}

export function clamp(x: number, min = 0, max = 1): number {
  return Math.max(min, Math.min(max, x));
}

export function ease(x: number): number {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
}

export function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Детерминированный шум 0..1, чтобы раскладка не прыгала между кадрами. */
export function rand(n: number): number {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
}

export function countLabel(n: number, one: string, few: string, many: string): string {
  const mod100 = n % 100;
  const mod10 = n % 10;
  const word = mod100 >= 11 && mod100 <= 14 ? many : mod10 === 1 ? one : mod10 >= 2 && mod10 <= 4 ? few : many;
  return `${n} ${word}`;
}

export type AssemblyCopy = {
  brand: string;
  hooksTitle: string;
  hooksSub: string;
  backsTitle: string;
  backsSub: string;
  readyTitle: string;
  machineIdle: string;
  machineWork: string;
  machineDone: string;
  captionIdle: string;
  captionWork: string;
  captionDone: string;
  subline: string;
  gridHint: string;
  gridDone: string;
  tagline: string;
  hookOne: string;
  hookFew: string;
  hookMany: string;
  backOne: string;
  backFew: string;
  backMany: string;
  reelsWord: string;
  readyCaption: [string, string];
  demoNote: string;
  finishLine: (n: number) => string;
};

/** Подобрать хук и подложку для i-го ролика так, чтобы соседние не повторяли одну картинку. */
export function recipeFor(index: number, hooks: number, backs: number): { hook: number; back: number } {
  if (hooks <= 0 || backs <= 0) return { hook: 0, back: 0 };
  const hook = index % hooks;
  const back = (index * 7 + Math.floor(index / hooks) * 3) % backs;
  return { hook, back };
}
