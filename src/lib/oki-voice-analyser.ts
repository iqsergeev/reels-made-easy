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

export function createMicAnalyser(stream: MediaStream): { analyser: AnalyserNode; stop: () => void } | null {
  if (typeof AudioContext === "undefined") return null;
  try {
    const ctx = new AudioContext();
    const src = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.7;
    src.connect(analyser);
    return {
      analyser,
      stop: () => {
        void ctx.close();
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

/** Только для тестов: сбросить граф, чтобы повторный хук не падал. */
export function resetTtsAnalyser() {
  hookedEl = null;
  ttsGraph = null;
}
