/**
 * Уровень звука для волны на панели OKI: микрофон пока человек говорит,
 * элемент озвучки - пока говорит OKI. Без звука в колонки с микрофона.
 */
export function readAnalyserLevel(analyser: AnalyserNode): number {
  const data = new Uint8Array(analyser.fftSize);
  analyser.getByteTimeDomainData(data);
  let sum = 0;
  for (let i = 0; i < data.length; i++) {
    const n = ((data[i] ?? 128) - 128) / 128;
    sum += n * n;
  }
  return Math.min(1, Math.sqrt(sum / data.length) * 3.4);
}

let primedMicCtx: AudioContext | null = null;

/**
 * Вызывать синхронно в нажатии «Поговорить с OKI» (1.421): Safari и iOS открывают AudioContext только по жесту.
 * Контекст, созданный позже (после ожидания микрофона), остаётся «suspended» - уровень звука всегда 0,
 * конец фразы не находится, и запись не уходит на распознавание.
 */
export function primeMicAnalyserContext(): void {
  if (typeof AudioContext === "undefined") return;
  try {
    if (!primedMicCtx || primedMicCtx.state === "closed") primedMicCtx = new AudioContext();
    void primedMicCtx.resume().catch(() => undefined);
  } catch {
    primedMicCtx = null;
  }
}

export type MicAnalyser = { analyser: AnalyserNode; stop: () => void; ctxState: () => string };

export function createMicAnalyser(stream: MediaStream): MicAnalyser | null {
  if (typeof AudioContext === "undefined") return null;
  try {
    const primed = primedMicCtx && primedMicCtx.state !== "closed" ? primedMicCtx : null;
    primedMicCtx = null;
    const ctx = primed ?? new AudioContext();
    // Если контекст всё же уснул (создан не в нажатии), будим его ещё раз.
    if (ctx.state !== "running") void ctx.resume().catch(() => undefined);
    const src = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.7;
    src.connect(analyser);
    return {
      analyser,
      ctxState: () => ctx.state,
      stop: () => {
        void ctx.close().catch(() => undefined);
      },
    };
  } catch {
    return null;
  }
}

type TtsGraph = {
  ctx: AudioContext;
  analyser: AnalyserNode;
};

let ttsGraph: TtsGraph | null = null;
let hookedEl: HTMLAudioElement | null = null;

/** Один раз вешает анализатор на элемент озвучки. Повторно вызывать безопасно. */
export function hookTtsAnalyser(el: HTMLAudioElement | null): AnalyserNode | null {
  if (!el || typeof AudioContext === "undefined") return null;
  if (ttsGraph && hookedEl === el) return ttsGraph.analyser;
  try {
    const ctx = ttsGraph?.ctx ?? new AudioContext();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.65;
    const src = ctx.createMediaElementSource(el);
    src.connect(analyser);
    analyser.connect(ctx.destination);
    ttsGraph = { ctx, analyser };
    hookedEl = el;
    return analyser;
  } catch {
    return ttsGraph?.analyser ?? null;
  }
}

export async function resumeAudioContext(): Promise<void> {
  const ctx = ttsGraph?.ctx;
  if (ctx && ctx.state === "suspended") {
    try {
      await ctx.resume();
    } catch {
      /* жест уже был, но контекст не открылся - волна просто не будет живой */
    }
  }
}

/** Только для тестов: сбросить подготовленный контекст. */
export function resetPrimedMicContext() {
  primedMicCtx = null;
}

/** Только для тестов: сбросить граф, чтобы повторный хук не падал. */
export function resetTtsAnalyser() {
  hookedEl = null;
  ttsGraph = null;
}
