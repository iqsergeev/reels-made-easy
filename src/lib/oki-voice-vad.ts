/**
 * 1.422: порог речи подстраивается под громкость микрофона.
 * В Safari уровень тихого голоса бывает около 0,06 - ниже прежнего постоянного порога 0,12,
 * поэтому конец фразы не находился и запись тянулась до ~20-30 с.
 * Первые ~400 мс записи меряем шумовой фон (нижняя часть замеров), порог = max(0,045, фон × 2), но не выше прежних 0,12.
 */

export const VAD_MIN_THRESHOLD = 0.045;
export const VAD_MAX_THRESHOLD = 0.12;
export const VAD_NOISE_FACTOR = 2;
export const VAD_CALIBRATION_MS = 400;

export type VadCalibration = { samples: number[]; done: boolean; threshold: number; floor: number };

export function createVadCalibration(): VadCalibration {
  return { samples: [], done: false, threshold: VAD_MAX_THRESHOLD, floor: 0 };
}

/** Добавить замер уровня. duringGate - микрофон ещё приглушён стартовым звуком, такой замер не считаем. */
export function vadSample(cal: VadCalibration, level: number, elapsedMs: number, duringGate = false): void {
  if (cal.done) return;
  if (!duringGate && Number.isFinite(level)) cal.samples.push(Math.max(0, level));
  if (elapsedMs >= VAD_CALIBRATION_MS && (cal.samples.length >= 3 || elapsedMs >= VAD_CALIBRATION_MS * 3)) {
    finishVadCalibration(cal);
  }
}

export function finishVadCalibration(cal: VadCalibration): void {
  if (cal.done) return;
  const sorted = [...cal.samples].sort((a, b) => a - b);
  // Нижние 30 % замеров: если человек начал говорить сразу, его голос не поднимет фон.
  const take = Math.max(1, Math.ceil(sorted.length * 0.3));
  const low = sorted.slice(0, take);
  const floor = low.length ? low.reduce((a, b) => a + b, 0) / low.length : 0;
  cal.floor = floor;
  cal.threshold = Math.min(VAD_MAX_THRESHOLD, Math.max(VAD_MIN_THRESHOLD, floor * VAD_NOISE_FACTOR));
  cal.done = true;
}

export function vadThreshold(cal: VadCalibration): number {
  return cal.done ? cal.threshold : VAD_MAX_THRESHOLD;
}
