/**
 * Пульс лица OKI в такт речи: чистые функции без DOM, чтобы их можно было проверить тестами.
 * Уровень звука (0..1) сглаживается с быстрой атакой и медленным спадом, затем превращается в
 * мягкое увеличение лица (не больше +12%) и подпрыгивание трёх точек.
 */

/** Верхняя граница увеличения лица: 1 + 0.12 = 1.12. */
export const PULSE_MAX = 0.12;
/** Подпрыгивание точек в единицах рисунка (рисунок 100x100). */
export const DOT_BOUNCE_UNITS = 9;
/** Постоянные времени сглаживания: звук нарастает быстро, спадает плавно. */
export const ATTACK_MS = 70;
export const RELEASE_MS = 260;

export type PulseMode = "live" | "demo";
export type PulseFaceState = "idle" | "listening" | "thinking" | "typing" | "speaking";

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Экспоненциальное сглаживание уровня: к большему значению идём за attackMs, к меньшему - за releaseMs.
 * Не зависит от частоты кадров (dtMs - время с прошлого кадра).
 */
export function smoothLevel(
  prev: number,
  target: number,
  dtMs: number,
  attackMs = ATTACK_MS,
  releaseMs = RELEASE_MS,
): number {
  const p = clamp01(prev);
  const t = clamp01(target);
  const dt = Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 0;
  if (dt === 0) return p;
  const tau = t > p ? attackMs : releaseMs;
  const k = 1 - Math.exp(-dt / Math.max(1, tau));
  const next = p + (t - p) * k;
  return Math.abs(next - t) < 0.002 ? t : next;
}

/** Сила пульса 0..1 из уровня звука: тихая речь (уровень около 0.3) уже даёт заметный отклик. */
export function pulseAmount(level: number): number {
  return clamp01(clamp01(level) * 1.5);
}

/** Масштаб лица по горизонтали и вертикали: лёгкое «дыхание» с небольшим сплющиванием, не больше 1.12. */
export function pulseScale(amount: number): { sx: number; sy: number } {
  const a = clamp01(amount);
  return { sx: 1 + PULSE_MAX * a, sy: 1 + PULSE_MAX * a * 0.7 };
}

/** Насколько приподнять точку (отрицательное - вверх). Точки качаются волной со сдвигом по номеру. */
export function dotBounceOffset(amount: number, tMs: number, index: number): number {
  const a = clamp01(amount);
  const wave = 0.5 + 0.5 * Math.sin(tMs / 110 + index * 1.7);
  return -DOT_BOUNCE_UNITS * a * (0.3 + 0.7 * wave);
}

/** Мягкий синтетический пульс «OKI думает», когда настоящего звука нет: 0.12..0.46, период 1.5 с. */
export function syntheticThinking(tMs: number): number {
  return 0.29 + 0.17 * Math.sin((tMs / 1500) * Math.PI * 2);
}

/** Синтетическая «речь» для демо на лендинге: несколько волн разной частоты дают живую неровную огибающую. */
export function syntheticSpeech(tMs: number): number {
  const a = 0.5 + 0.5 * Math.sin(tMs / 170);
  const b = 0.5 + 0.5 * Math.sin(tMs / 410 + 1.3);
  const c = 0.5 + 0.5 * Math.sin(tMs / 950 + 0.4);
  return clamp01(0.12 + 0.5 * a * b + 0.28 * c);
}

/**
 * Какой уровень сейчас «хочет» лицо.
 * live: говорит OKI или человек - настоящий уровень звука, думает - мягкий синтетический пульс.
 * demo: всё синтетическое (лендинг, звука нет).
 */
export function pulseTarget(input: { state: PulseFaceState; mode: PulseMode; liveLevel: number; tMs: number }): number {
  const { state, mode, liveLevel, tMs } = input;
  if (state === "thinking" || state === "typing") return syntheticThinking(tMs);
  if (state === "idle") return 0;
  if (mode === "demo") return syntheticSpeech(tMs) * (state === "listening" ? 0.85 : 1);
  return clamp01(liveLevel);
}
