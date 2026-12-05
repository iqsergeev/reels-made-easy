import { useCallback, useEffect, useRef, useState } from "react";
import { Maximize2, Mic, MicOff, Minimize2, Sparkles, Square } from "lucide-react";
import { cn } from "@/lib/utils";
import type { AgentTask } from "@/lib/agent-tasks";
import {
  effectiveJarvisPhase,
  emitJarvis,
  JARVIS_PROCESSING_MS,
  subscribeJarvis,
  type JarvisPhase,
  type JarvisSignal,
} from "@/lib/jarvis-signal";

/** Цвета продуктов на схеме: по порядку групп, координатор - белый. */
export const JARVIS_PRODUCT_COLORS = ["#5EE7FF", "#FF9F6E", "#A78BFA", "#5CF2A6", "#FFD166"];

const DEMO_PHRASES = [
  "Собери пять роликов про утренние привычки и поставь их в медиаплан",
  "Какие ролики ждут подтверждения на этой неделе?",
  "Придумай хуки для нового направления и проверь тексты",
  "Опубликуй завтра в девять утра и в шесть вечера",
];
const DEMO_LISTEN_MS = 5600;
const DEMO_CYCLE_MS = DEMO_LISTEN_MS + JARVIS_PROCESSING_MS + 1000;

type Node = { color: string; tester: boolean; coordinator: boolean };

export const JARVIS_PHASE_LABEL: Record<JarvisPhase, string> = {
  idle: "Агенты на связи",
  listening: "Слушаю…",
  processing: "Обрабатываю…",
};

function nodesFrom(groups: { product: string; agents: AgentTask[] }[]): Node[] {
  const out: Node[] = [];
  let colorIdx = 0;
  for (const g of groups) {
    const color = g.product ? (JARVIS_PRODUCT_COLORS[colorIdx++ % JARVIS_PRODUCT_COLORS.length] ?? "#5EE7FF") : "#FFFFFF";
    for (const a of g.agents) out.push({ color, tester: a.isTester, coordinator: !g.product });
  }
  return out;
}

function reducedMotion(): boolean {
  return typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
}

type Recog = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

/**
 * «Jarvis» (только админ): эффектная схема команды агентов, которая реагирует на голос.
 * Сигнал приходит из микрофона чата (эта вкладка, другая вкладка, другое устройство),
 * из «Демо Jarvis» без микрофона или из микрофона прямо на этой странице.
 */
export function JarvisPanel({
  groups,
  userId,
  onPhaseChange,
}: {
  groups: { product: string; agents: AgentTask[] }[];
  userId: string | null;
  onPhaseChange?: (phase: JarvisPhase) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const sigRef = useRef<JarvisSignal | null>(null);
  const nodesRef = useRef<Node[]>([]);
  nodesRef.current = nodesFrom(groups);
  const [phase, setPhase] = useState<JarvisPhase>("idle");
  const [spoken, setSpoken] = useState("");
  const [demo, setDemo] = useState(false);
  const [mic, setMic] = useState(false);
  const [micError, setMicError] = useState(false);
  const [full, setFull] = useState(false);
  const onPhaseRef = useRef(onPhaseChange);
  onPhaseRef.current = onPhaseChange;

  // Приём сигналов.
  useEffect(() => {
    return subscribeJarvis(userId, (s) => {
      sigRef.current = s;
      if (s.text) setSpoken(s.text);
      setPhase(effectiveJarvisPhase(s, Date.now()));
    });
  }, [userId]);

  // «Обрабатываю» гаснет само, зависшее «Слушаю» - тоже.
  useEffect(() => {
    const t = setInterval(() => {
      setPhase(effectiveJarvisPhase(sigRef.current, Date.now()));
    }, 250);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    onPhaseRef.current?.(phase);
    if (phase === "idle") {
      const t = setTimeout(() => setSpoken(""), 4000);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [phase]);

  // «Демо Jarvis»: сценарий без микрофона.
  useEffect(() => {
    if (!demo) return;
    const start = Date.now();
    let phraseIdx = 0;
    let lastCycle = 0;
    const t = setInterval(() => {
      const el = Date.now() - start;
      const cycle = Math.floor(el / DEMO_CYCLE_MS);
      if (cycle !== lastCycle) {
        lastCycle = cycle;
        phraseIdx = (phraseIdx + 1) % DEMO_PHRASES.length;
      }
      const inCycle = el % DEMO_CYCLE_MS;
      const phrase = DEMO_PHRASES[phraseIdx] ?? "";
      if (inCycle < DEMO_LISTEN_MS) {
        const chars = Math.ceil((inCycle / (DEMO_LISTEN_MS - 600)) * phrase.length);
        const words = phrase.slice(0, Math.min(phrase.length, chars));
        const level = Math.min(1, 0.25 + Math.abs(Math.sin(el / 140)) * 0.5 + Math.random() * 0.3);
        emitJarvis({ phase: "listening", level, text: words, source: "demo" }, { force: true });
      } else if (inCycle < DEMO_LISTEN_MS + JARVIS_PROCESSING_MS) {
        if (sigRef.current?.phase !== "processing" || sigRef.current.source !== "demo")
          emitJarvis({ phase: "processing", level: 0, text: phrase, source: "demo" }, { force: true });
      } else if (sigRef.current?.phase !== "idle") {
        emitJarvis({ phase: "idle", source: "demo" }, { force: true });
      }
    }, 70);
    return () => {
      clearInterval(t);
      emitJarvis({ phase: "idle", source: "demo" }, { force: true });
    };
  }, [demo]);

  // Микрофон прямо на этой странице: громкость с AnalyserNode, текст - распознаванием браузера, если оно есть.
  useEffect(() => {
    if (!mic) return;
    let stopped = false;
    let stream: MediaStream | null = null;
    let ctx: AudioContext | null = null;
    let rec: Recog | null = null;
    let tick: ReturnType<typeof setInterval> | null = null;
    let text = "";
    let level = 0;
    setMicError(false);
    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (stopped) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        const Ctx =
          window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        ctx = new Ctx();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        const buf = new Uint8Array(new ArrayBuffer(analyser.fftSize));
        ctx.createMediaStreamSource(stream).connect(analyser);
        const w = window as Window & { SpeechRecognition?: new () => Recog; webkitSpeechRecognition?: new () => Recog };
        const SR = w.SpeechRecognition ?? w.webkitSpeechRecognition;
        const coarse = window.matchMedia?.("(pointer: coarse)").matches;
        if (SR && !coarse) {
          try {
            rec = new SR();
            rec.lang = "ru-RU";
            rec.interimResults = true;
            rec.continuous = true;
            rec.onresult = (ev) => {
              const parts: string[] = [];
              for (let i = 0; i < ev.results.length; i++) parts.push(ev.results[i]?.[0]?.transcript ?? "");
              text = parts.join(" ").replace(/\s+/g, " ").trim();
            };
            rec.onerror = () => {};
            rec.onend = () => {
              if (!stopped) {
                try {
                  rec?.start();
                } catch {
                  /* уже идёт */
                }
              }
            };
            rec.start();
          } catch {
            rec = null;
          }
        }
        tick = setInterval(() => {
          analyser.getByteTimeDomainData(buf);
          let sum = 0;
          for (let i = 0; i < buf.length; i++) {
            const v = ((buf[i] ?? 128) - 128) / 128;
            sum += v * v;
          }
          const raw = Math.min(1, Math.sqrt(sum / buf.length) * 4);
          level = level * 0.5 + raw * 0.5;
          emitJarvis({ phase: "listening", level, text, source: "page" }, { force: true });
        }, 60);
      } catch {
        if (!stopped) {
          setMicError(true);
          setMic(false);
        }
      }
    })();
    return () => {
      stopped = true;
      if (tick) clearInterval(tick);
      try {
        rec?.stop();
      } catch {
        /* уже остановлено */
      }
      stream?.getTracks().forEach((tr) => tr.stop());
      void ctx?.close().catch(() => {});
      if (stream) {
        emitJarvis({ phase: "processing", level: 0, text, source: "page" }, { force: true });
        setTimeout(() => emitJarvis({ phase: "idle", source: "page" }, { force: true }), JARVIS_PROCESSING_MS);
      }
    };
  }, [mic]);

  // На весь экран: Esc сворачивает, страница под схемой не прокручивается.
  useEffect(() => {
    if (!full) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFull(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [full]);

  // Рисование.
  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const box = boxRef.current;
    if (!canvas || !box) return () => {};
    const ctx = canvas.getContext("2d");
    if (!ctx) return () => {};
    const reduce = reducedMotion();
    let raf = 0;
    let w = 0;
    let h = 0;
    let level = 0;
    let energy = 0.15;
    let lastPhase: JarvisPhase = "idle";
    let phaseAt = performance.now();
    const resize = () => {
      const r = box.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = Math.max(1, r.width);
      h = Math.max(1, r.height);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    ro?.observe(box);

    const frame = (nowMs: number) => {
      raf = requestAnimationFrame(frame);
      const t = (reduce ? nowMs * 0.15 : nowMs) / 1000;
      const sig = sigRef.current;
      const ph = effectiveJarvisPhase(sig, Date.now());
      if (ph !== lastPhase) {
        lastPhase = ph;
        phaseAt = nowMs;
      }
      const targetLevel = ph === "listening" ? (sig?.level ?? 0) : 0;
      level += (targetLevel - level) * 0.25;
      const targetEnergy = ph === "listening" ? 0.45 + level * 0.55 : ph === "processing" ? 0.75 : 0.15;
      energy += (targetEnergy - energy) * 0.06;

      ctx.clearRect(0, 0, w, h);
      const cx = w / 2;
      const cy = h / 2;
      const R = Math.max(22, Math.min(w, h) * 0.13);
      const rx = Math.min(w / 2 - 18, Math.max(R * 2.6, w * 0.42));
      const ry = Math.min(h / 2 - 16, Math.max(R * 2.1, h * 0.4));
      const nodes = nodesRef.current;
      const n = nodes.length || 1;
      const sweep = ph === "processing" ? ((nowMs - phaseAt) / 1000) * 14 : -99;

      // Узлы по эллипсу: координатор сверху, дальше по продуктам по часовой.
      const pos = nodes.map((_, i) => {
        const a = -Math.PI / 2 + (i / n) * Math.PI * 2 + (reduce ? 0 : Math.sin(t * 0.2) * 0.04);
        return { x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry };
      });

      ctx.globalCompositeOperation = "lighter";
      // Линии к центру.
      nodes.forEach((node, i) => {
        const p = pos[i]!;
        const d = Math.abs(((sweep - i) % n + n) % n);
        const hit = ph === "processing" ? Math.max(0, 1 - Math.min(d, n - d) / 3) : 0;
        const alpha = 0.05 + energy * 0.16 + hit * 0.5;
        const g = ctx.createLinearGradient(cx, cy, p.x, p.y);
        g.addColorStop(0, `rgba(94,231,255,${alpha})`);
        g.addColorStop(1, hexA(node.color, alpha * 1.4));
        ctx.strokeStyle = g;
        ctx.lineWidth = 1 + hit * 1.5;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      });

      // Частицы по линиям: слушаем - текут к центру, обрабатываем - к агентам.
      if (!reduce) {
        const speed = 0.18 + energy * 0.7;
        nodes.forEach((node, i) => {
          const p = pos[i]!;
          for (let k = 0; k < 2; k++) {
            const f = (t * speed + i * 0.137 + k * 0.5) % 1;
            const along = ph === "processing" ? f : 1 - f;
            const x = cx + (p.x - cx) * along;
            const y = cy + (p.y - cy) * along;
            const size = 1.2 + energy * 2.2;
            const a = (0.15 + energy * 0.75) * Math.sin(Math.PI * f);
            dot(ctx, x, y, size * 2.4, hexA(node.color, a * 0.35));
            dot(ctx, x, y, size, hexA("#FFFFFF", a));
          }
        });
      }

      // Волны вокруг ядра.
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        const steps = 120;
        for (let s = 0; s <= steps; s++) {
          const a = (s / steps) * Math.PI * 2;
          const amp = R * 0.13 * (0.15 + level * 1.9 + (ph === "processing" ? 0.35 : 0));
          const r =
            R * (1.32 + k * 0.3) +
            Math.sin(a * (5 + k * 2) + t * (2.2 + k * 0.7)) * amp +
            Math.sin(a * 3 - t * 1.3 + k) * R * 0.04;
          const x = cx + Math.cos(a) * r;
          const y = cy + Math.sin(a) * r;
          if (s === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = k === 1 ? `rgba(255,159,110,${0.18 + energy * 0.4})` : `rgba(94,231,255,${0.22 + energy * 0.5 - k * 0.06})`;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      // Дуги «обрабатываю».
      if (ph === "processing") {
        for (let k = 0; k < 3; k++) {
          const a0 = t * (2.4 + k * 0.9) * (k % 2 ? -1 : 1) + k * 2.1;
          ctx.beginPath();
          ctx.arc(cx, cy, R * (2.05 + k * 0.18), a0, a0 + 0.9);
          ctx.strokeStyle = k === 1 ? "rgba(255,159,110,0.8)" : "rgba(94,231,255,0.75)";
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }
      }

      // Ядро.
      const breathe = reduce ? 0 : Math.sin(t * 2) * 0.04;
      const orbR = R * (1 + level * 0.32 + breathe + (ph === "processing" ? 0.08 : 0));
      const halo = ctx.createRadialGradient(cx, cy, 0, cx, cy, orbR * 2.6);
      halo.addColorStop(0, `rgba(94,231,255,${0.25 + energy * 0.35})`);
      halo.addColorStop(1, "rgba(94,231,255,0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, orbR * 2.6, 0, Math.PI * 2);
      ctx.fill();
      const core = ctx.createRadialGradient(cx - orbR * 0.25, cy - orbR * 0.3, orbR * 0.05, cx, cy, orbR);
      core.addColorStop(0, "rgba(255,255,255,0.95)");
      core.addColorStop(0.35, `rgba(150,240,255,${0.75 + energy * 0.2})`);
      core.addColorStop(0.8, ph === "processing" ? "rgba(255,159,110,0.55)" : "rgba(40,140,255,0.45)");
      core.addColorStop(1, "rgba(20,60,160,0)");
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(cx, cy, orbR, 0, Math.PI * 2);
      ctx.fill();

      // Агенты.
      nodes.forEach((node, i) => {
        const p = pos[i]!;
        const d = Math.abs(((sweep - i) % n + n) % n);
        const hit = ph === "processing" ? Math.max(0, 1 - Math.min(d, n - d) / 3) : 0;
        const pulse = ph === "listening" && !reduce ? (Math.sin(t * 6 + i) * 0.5 + 0.5) * level : 0;
        const r = (node.coordinator ? 7 : 5) + hit * 3 + pulse * 2.5;
        dot(ctx, p.x, p.y, r * 3, hexA(node.color, 0.12 + energy * 0.25 + hit * 0.4));
        dot(ctx, p.x, p.y, r, hexA(node.color, 0.55 + energy * 0.35 + hit * 0.1));
        if (node.tester) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, r + 3.5, 0, Math.PI * 2);
          ctx.strokeStyle = hexA("#FFFFFF", 0.5 + hit * 0.4);
          ctx.lineWidth = 1.2;
          ctx.setLineDash([2, 2]);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      });
      ctx.globalCompositeOperation = "source-over";
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
    };
  }, []);

  useEffect(() => draw(), [draw]);

  const active = phase !== "idle";

  return (
    <section
      className={cn(
        "jarvis-panel relative min-w-0 overflow-hidden text-white",
        full ? "fixed inset-0 z-[80] flex h-[100dvh] w-screen flex-col" : "mt-5 rounded-3xl",
      )}
      style={{
        background:
          "radial-gradient(120% 90% at 50% 45%, #0d2340 0%, #070d1c 55%, #04060d 100%)",
        boxShadow: active && !full ? "0 0 0 1px rgba(94,231,255,0.35), 0 0 40px rgba(94,231,255,0.18)" : undefined,
      }}
      data-testid="jarvis-panel"
      data-phase={phase}
      aria-label="Jarvis"
    >
      <div className="flex min-w-0 items-center justify-between gap-2 px-4 pt-3 sm:px-5 sm:pt-4">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={cn(
              "inline-block size-2.5 shrink-0 rounded-full",
              phase === "listening" ? "bg-red-500" : phase === "processing" ? "bg-[#FF9F6E]" : "bg-[#5EE7FF]",
              active && "animate-pulse",
            )}
            aria-hidden
          />
          <span className="truncate text-[13px] font-semibold uppercase tracking-[0.2em] text-white/80">Jarvis</span>
        </div>
        <span className="shrink-0 text-[12px] text-white/50">{groups.reduce((s, g) => s + g.agents.length, 0)} агентов</span>
      </div>

      <div
        ref={boxRef}
        className={cn("relative min-w-0", full ? "flex-1" : "h-[300px] sm:h-[380px]")}
      >
        <canvas ref={canvasRef} className="absolute inset-0 block" aria-hidden />
      </div>

      <div className={cn("min-w-0 px-4 text-center sm:px-6", full ? "pb-4" : "-mt-10 pb-3")}>
        <p
          className={cn("text-[24px] font-semibold leading-tight sm:text-[28px]", active ? "text-white" : "text-white/70")}
          data-testid="jarvis-status"
          aria-live="polite"
        >
          {JARVIS_PHASE_LABEL[phase]}
        </p>
        <p className="mx-auto mt-1.5 min-h-[44px] max-w-[640px] break-words text-[15px] leading-snug text-white/75 sm:text-[16px]">
          {spoken ? `«${spoken}»` : active ? "" : "Скажи что-нибудь в микрофон чата - агенты услышат здесь."}
        </p>
      </div>

      <div className="flex min-w-0 flex-wrap justify-center gap-2 px-3 pb-4 sm:px-5" data-testid="jarvis-controls">
        <button
          type="button"
          onClick={() => {
            setMic(false);
            setDemo((v) => !v);
          }}
          aria-pressed={demo}
          className={cn(
            "inline-flex h-11 min-w-0 items-center gap-2 rounded-full px-4 text-[15px] font-medium transition-colors",
            demo ? "bg-[#5EE7FF] text-[#04121f]" : "bg-white/10 text-white hover:bg-white/15",
          )}
          data-testid="jarvis-demo"
        >
          {demo ? <Square className="size-4" aria-hidden /> : <Sparkles className="size-4" aria-hidden />}
          {demo ? "Остановить демо" : "Демо Jarvis"}
        </button>
        <button
          type="button"
          onClick={() => {
            setDemo(false);
            setMic((v) => !v);
          }}
          aria-pressed={mic}
          className={cn(
            "inline-flex h-11 min-w-0 items-center gap-2 rounded-full px-4 text-[15px] font-medium transition-colors",
            mic ? "bg-red-600 text-white" : "bg-white/10 text-white hover:bg-white/15",
          )}
          data-testid="jarvis-mic"
        >
          {mic ? <MicOff className="size-4" aria-hidden /> : <Mic className="size-4" aria-hidden />}
          {mic ? "Выключить микрофон" : "Микрофон здесь"}
        </button>
        <button
          type="button"
          onClick={() => setFull((v) => !v)}
          aria-pressed={full}
          className="inline-flex h-11 min-w-0 items-center gap-2 rounded-full bg-white/10 px-4 text-[15px] font-medium text-white hover:bg-white/15"
          data-testid="jarvis-full"
        >
          {full ? <Minimize2 className="size-4" aria-hidden /> : <Maximize2 className="size-4" aria-hidden />}
          {full ? "Свернуть" : "На весь экран"}
        </button>
      </div>
      {micError && (
        <p className="px-4 pb-4 text-center text-[13px] text-white/70" role="alert">
          Нет доступа к микрофону. Разреши его в настройках браузера.
        </p>
      )}
    </section>
  );
}

function hexA(hex: string, a: number): string {
  const v = hex.replace("#", "");
  const r = parseInt(v.slice(0, 2), 16);
  const g = parseInt(v.slice(2, 4), 16);
  const b = parseInt(v.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
}

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.1, r), 0, Math.PI * 2);
  ctx.fill();
}
