import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import {
  dotBounceOffset,
  pulseAmount,
  pulseScale,
  pulseTarget,
  smoothLevel,
  type PulseMode,
} from "@/lib/oki-face-pulse";

/**
 * Живое лицо OKI по видео-референсу владельца (круг 72 px, глаза 10x24, зазор 12).
 * Круг белый и стоит на месте, двигаются только глаза: сдвиг + поворот на 35 градусов в сторону взгляда.
 * Покой (OKI ждёт): вверх-вправо (моргание) - вниз-влево - вверх-вправо - центр, паузы 1-2 с, примерно 10 с на круг.
 * Готовит ответ: глаза гаснут, круг сжимается до 22 %, по бокам появляются две точки, по ним слева направо
 * бежит белая подсветка (остальные серые #666), 1 с на круг.
 * Ответ пришёл: точки гаснут, круг возвращается, глаза появляются прищуром и пружиной уходят вверх-влево, затем центр и покой.
 * Анимируются только transform, opacity и fill; размер блока фиксирован - вокруг ничего не прыгает.
 * prefers-reduced-motion: глаза по центру без движения, точки без волны.
 *
 * Пульс в такт речи (проп pulse): уровень звука сглаживается, лицо мягко «дышит», а точки подпрыгивают волной.
 * pulse="live" - настоящий уровень (level или levelSource); pulse="demo" - синтетический (лендинг).
 */
export type OkiFaceState = "idle" | "listening" | "thinking" | "typing" | "speaking";

type Mode = "face" | "dots";

export function okiFaceMode(state: OkiFaceState): Mode {
  return state === "idle" || state === "speaking" ? "face" : "dots";
}

type Gaze = { x: number; y: number; rot: number };

/** Эталон владельца: круг 72 px, глаза 10x24 px, зазор 12 px. Переводим в единицы viewBox (100 / 72). */
const K = 100 / 72;
const u = (px: number) => Math.round(px * K * 100) / 100;
const GAZES: Record<string, Gaze> = {
  center: { x: 0, y: 0, rot: 0 },
  upRight: { x: u(12), y: u(-10), rot: 35 },
  downLeft: { x: u(-12), y: u(10), rot: -35 },
  upLeft: { x: u(-12), y: u(-10), rot: -35 },
  squint: { x: 0, y: u(-12), rot: 15 },
};
/** Покой (OKI ждёт): взгляды с паузами по 1-2 с, примерно 10 с на круг. blink - через сколько мс после начала паузы моргнуть. */
const IDLE_STEPS: ReadonlyArray<{ g: string; hold: number; blink?: number }> = [
  { g: "upRight", hold: 1900, blink: 800 },
  { g: "downLeft", hold: 1800 },
  { g: "upRight", hold: 1600, blink: 700 },
  { g: "center", hold: 2300, blink: 1200 },
];
const SPEAK_STEPS: ReadonlyArray<{ g: string; hold: number; blink?: number }> = [
  { g: "center", hold: 1100, blink: 500 },
  { g: "upRight", hold: 1000 },
  { g: "center", hold: 1300 },
  { g: "upLeft", hold: 1000, blink: 500 },
];

const SPRING = "cubic-bezier(0.34, 1.56, 0.64, 1)";
const EASE = "ease-in-out";
const MOVE_MS = 500;
const MORPH_MS = 420;
/** Круг сжимается до 22 %, боковые точки такого же размера (r = 11) на расстоянии 16 px (в единицах viewBox - 22) от края. */
const DOT_SCALE = 0.22;
const DOT_X = 44;
const eyeT = (g: Gaze) => "translate(" + g.x + "px, " + g.y + "px) rotate(" + g.rot + "deg)";

function prefersReduced(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

function useReducedMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduce(mq.matches);
    sync();
    mq.addEventListener?.("change", sync);
    return () => mq.removeEventListener?.("change", sync);
  }, []);
  return reduce;
}

function setT(el: Element | null, transform: string, transition?: string) {
  if (!el) return;
  const s = (el as SVGElement).style;
  if (transition !== undefined) s.transition = transition;
  s.transform = transform;
}

function anim(el: Element | null, frames: Keyframe[], ms: number, easing = EASE): Animation | null {
  if (!el || typeof (el as Element & { animate?: unknown }).animate !== "function") return null;
  return (el as Element).animate(frames, { duration: ms, easing, fill: "forwards" });
}

export function OkiFace({
  state,
  size = 32,
  className,
  testId,
  svgTestId,
  label,
  fill,
  cut,
  pulse,
  level,
  levelSource,
  fluid,
}: {
  state: OkiFaceState;
  /** Сторона квадрата в px. Блок всегда ровно такого размера. */
  size?: number;
  className?: string;
  testId?: string;
  svgTestId?: string;
  label?: string;
  /** Цвет круга и точек. По умолчанию - белый (в светлой теме тёмный). */
  fill?: string;
  /** Цвет глаз-вырезов: фон под лицом. */
  cut?: string;
  /** Пульс в такт звуку: "live" - настоящий уровень, "demo" - синтетический. Без пропа лицо не пульсирует. */
  pulse?: PulseMode | undefined;
  /** Живой уровень звука 0..1 (для pulse="live"). */
  level?: number;
  /** Читалка уровня без перерисовки React (для pulse="live"); главнее level. */
  levelSource?: () => number;
  /** Лицо занимает всю ширину и высоту родителя (size игнорируется). */
  fluid?: boolean;
}) {
  const reduce = useReducedMotion();
  const mode = okiFaceMode(state);

  const head = useRef<SVGGElement>(null);
  const white = useRef<SVGGElement>(null);
  const body = useRef<SVGCircleElement>(null);
  const dotL = useRef<SVGCircleElement>(null);
  const dotR = useRef<SVGCircleElement>(null);
  const eyes = useRef<SVGGElement>(null);
  const shapeL = useRef<SVGGElement>(null);
  const shapeR = useRef<SVGGElement>(null);
  const lidL = useRef<SVGRectElement>(null);
  const lidR = useRef<SVGRectElement>(null);
  const shown = useRef<Mode | null>(null);
  /** Ответ только что пришёл: покой начинается с «пробуждения» (прищур и пружинный взгляд). */
  const wakeRef = useRef(false);
  const pulseG = useRef<SVGGElement>(null);
  const eyeAmp = useRef<SVGGElement>(null);
  const bounceL = useRef<SVGGElement>(null);
  const bounceR = useRef<SVGGElement>(null);
  const bounceC = useRef<SVGGElement>(null);
  /** Корневой span: свечение вешаем на него, а не на svg - иначе увеличенный круг обрезается рамкой svg. */
  const svgEl = useRef<HTMLSpanElement>(null);
  const levelRef = useRef(level ?? 0);
  levelRef.current = level ?? 0;
  const sourceRef = useRef(levelSource);
  sourceRef.current = levelSource;
  const stateRef = useRef(state);
  stateRef.current = state;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const smoothRef = useRef(0);
  const faceKRef = useRef(mode === "face" ? 1 : 0);
  const [visual, setVisual] = useState<Mode | "morph">(mode);

  // Перевод «лицо ↔ точки». Первый показ - сразу в нужном виде, без анимации.
  useEffect(() => {
    const prev = shown.current;
    shown.current = mode;
    const all = [body.current, bounceL.current, bounceR.current, eyes.current, lidL.current, lidR.current];
    const cancelAll = () => {
      for (const el of all) el?.getAnimations?.().forEach((a) => a.cancel());
    };
    const setOpacity = (el: Element | null, v: string) => {
      if (el) (el as SVGElement).style.opacity = v;
    };
    const instant = prev === null || prev === mode || reduce || prefersReduced();
    const timers: number[] = [];
    if (instant) {
      cancelAll();
      setVisual(mode);
      if (mode === "dots") {
        setT(body.current, "scale(" + DOT_SCALE + ")", "none");
        setOpacity(bounceL.current, "1");
        setOpacity(bounceR.current, "1");
        setOpacity(eyes.current, "0");
      } else {
        setT(body.current, "scale(1)", "none");
        setOpacity(bounceL.current, "0");
        setOpacity(bounceR.current, "0");
        setOpacity(eyes.current, "1");
        setT(eyes.current, eyeT(GAZES["center"]!), "none");
        setT(lidL.current, "scale(1, 1)", "none");
        setT(lidR.current, "scale(1, 1)", "none");
      }
      return;
    }
    cancelAll();
    setVisual("morph");
    if (mode === "dots") {
      // Глаза гаснут, круг сжимается до 22 %, по бокам появляются две точки.
      anim(eyes.current, [{ opacity: 1 }, { opacity: 0 }], 200, "ease-out");
      anim(body.current, [{ transform: "scale(1)" }, { transform: "scale(" + DOT_SCALE + ")" }], MORPH_MS);
      for (const g of [bounceL.current, bounceR.current]) anim(g, [{ opacity: 0 }, { opacity: 1 }], MORPH_MS, "ease-out");
      timers.push(
        window.setTimeout(() => {
          setVisual("dots");
          setOpacity(eyes.current, "0");
          setOpacity(bounceL.current, "1");
          setOpacity(bounceR.current, "1");
          setT(body.current, "scale(" + DOT_SCALE + ")", "none");
          for (const el of all) el?.getAnimations?.().forEach((a) => a.cancel());
        }, MORPH_MS + 20),
      );
    } else {
      // Ответ пришёл: боковые точки гаснут, круг возвращается, глаза появляются прищуром. Дальше пружинный взгляд вверх-влево делает покой.
      wakeRef.current = true;
      setT(eyes.current, eyeT(GAZES["squint"]!), "none");
      setT(lidL.current, "scale(1, 0.15)", "none");
      setT(lidR.current, "scale(1, 0.15)", "none");
      anim(body.current, [{ transform: "scale(" + DOT_SCALE + ")" }, { transform: "scale(1)" }], MORPH_MS);
      for (const g of [bounceL.current, bounceR.current]) anim(g, [{ opacity: 1 }, { opacity: 0 }], 200, "ease-out");
      anim(eyes.current, [{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }], MORPH_MS, "linear");
      timers.push(
        window.setTimeout(() => {
          setVisual("face");
          setT(body.current, "scale(1)", "none");
          setOpacity(bounceL.current, "0");
          setOpacity(bounceR.current, "0");
          setOpacity(eyes.current, "1");
          for (const el of all) el?.getAnimations?.().forEach((a) => a.cancel());
        }, MORPH_MS + 20),
      );
    }
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [mode, reduce]);

  // Пульс в такт звуку. Работает только при pulse и без prefers-reduced-motion; React не перерисовываем.
  useEffect(() => {
    const resetPulse = () => {
      if (pulseG.current) pulseG.current.style.transform = "";
      if (eyeAmp.current) eyeAmp.current.style.transform = "";
      for (const g of [bounceL.current, bounceR.current, bounceC.current]) if (g) g.style.transform = "";
      if (svgEl.current) svgEl.current.style.filter = "";
    };
    if (!pulse || reduce || prefersReduced() || typeof window === "undefined") {
      smoothRef.current = 0;
      resetPulse();
      return;
    }
    let raf = 0;
    let last = 0;
    const frame = (now: number) => {
      raf = window.requestAnimationFrame(frame);
      if (typeof document !== "undefined" && document.hidden) {
        last = 0;
        return;
      }
      const dt = last ? Math.min(100, now - last) : 16;
      last = now;
      const live = sourceRef.current ? sourceRef.current() : levelRef.current;
      const target = pulseTarget({
        state: stateRef.current,
        mode: pulse,
        liveLevel: live,
        tMs: now,
      });
      smoothRef.current = smoothLevel(smoothRef.current, target, dt);
      // Лицо и точки плавно уступают друг другу, чтобы при морфе ничего не дёргалось.
      faceKRef.current = smoothLevel(faceKRef.current, modeRef.current === "face" ? 1 : 0, dt, 140, 140);
      const amount = pulseAmount(smoothRef.current);
      const faceAmount = amount * faceKRef.current;
      const dotAmount = amount * (1 - faceKRef.current);
      const { sx, sy } = pulseScale(faceAmount);
      if (pulseG.current)
        pulseG.current.style.transform = faceAmount > 0.002 ? `scale(${sx.toFixed(4)}, ${sy.toFixed(4)})` : "";
      if (eyeAmp.current) {
        const e = 1 + 0.1 * faceAmount;
        eyeAmp.current.style.transform =
          faceAmount > 0.002 ? `scale(${e.toFixed(4)}, ${(1 + 0.18 * faceAmount).toFixed(4)})` : "";
      }
      [bounceL.current, bounceC.current, bounceR.current].forEach((g, i) => {
        if (!g) return;
        const y = dotAmount > 0.002 ? dotBounceOffset(dotAmount, now, i) : 0;
        g.style.transform = y ? `translateY(${y.toFixed(2)}px)` : "";
      });
      if (svgEl.current) {
        svgEl.current.style.filter =
          amount > 0.02 ? `drop-shadow(0 0 ${(amount * 7).toFixed(1)}px var(--oki-face-glow, transparent))` : "";
      }
    };
    raf = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(raf);
  }, [pulse, reduce]);

  // Покой: взгляды по кругу с паузами и моргание. При reduced motion - глаза по центру без движения.
  useEffect(() => {
    if (mode !== "face") return;
    let alive = true;
    const timers = new Set<number>();
    const later = (fn: () => void, ms: number) => {
      const id = window.setTimeout(() => {
        timers.delete(id);
        if (alive) fn();
      }, ms);
      timers.add(id);
    };
    const lids = () => [lidL.current, lidR.current];
    const blink = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      for (const lid of lids()) setT(lid, "scale(1, 0.1)", "transform 100ms ease-in");
      later(() => {
        for (const lid of lids()) setT(lid, "scale(1, 1)", "transform 100ms ease-out");
      }, 100);
    };
    const look = (g: Gaze, tr = "transform " + MOVE_MS + "ms " + EASE) => setT(eyes.current, eyeT(g), tr);
    const reduced = reduce || prefersReduced();
    if (reduced) {
      look(GAZES["center"]!, "none");
      return () => {
        alive = false;
        timers.forEach((t) => window.clearTimeout(t));
        timers.clear();
      };
    }
    const steps = state === "speaking" ? SPEAK_STEPS : IDLE_STEPS;
    let i = 0;
    const step = () => {
      const s = steps[i % steps.length]!;
      i += 1;
      if (!(typeof document !== "undefined" && document.hidden)) {
        look(GAZES[s.g]!);
        if (s.blink !== undefined) later(blink, MOVE_MS + s.blink);
      }
      later(step, MOVE_MS + s.hold);
    };
    if (wakeRef.current) {
      // Только что пришёл ответ: прищур -> резкий пружинный взгляд вверх-влево -> центр -> дальше покой.
      wakeRef.current = false;
      later(() => {
        look(GAZES["upLeft"]!, "transform 420ms " + SPRING);
        for (const lid of lids()) setT(lid, "scale(1, 1)", "transform 420ms " + SPRING);
      }, 480);
      later(() => look(GAZES["center"]!), 480 + 420 + 1100);
      later(step, 480 + 420 + 1100 + MOVE_MS + 900);
    } else {
      later(step, 700);
    }
    return () => {
      alive = false;
      timers.forEach((t) => window.clearTimeout(t));
      timers.clear();
    };
  }, [mode, reduce, state]);

  const fillColor = fill ?? "var(--oki-face-fill, #ffffff)";
  const cutColor = cut ?? "var(--oki-face-cut, #1f1f1f)";
  const box = { transformBox: "fill-box", transformOrigin: "center" } as const;

  return (
    <span
      ref={svgEl}
      className={cn("oki-face relative inline-block shrink-0", className)}
      style={fluid ? { width: "100%", height: "100%" } : { width: size, height: size }}
      data-testid={testId}
      data-state={state}
      data-mode={visual}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <svg
        viewBox="0 0 100 100"
        width={fluid ? "100%" : size}
        height={fluid ? "100%" : size}
        className="block overflow-visible"
        aria-hidden="true"
        focusable="false"
        data-testid={svgTestId}
      >
        <g ref={pulseG} style={{ transformBox: "view-box", transformOrigin: "50% 50%" }}>
          <g ref={head} style={{ ...box, willChange: "transform" }}>
            <g ref={white} fill={fillColor} className={cn(visual === "dots" && "oki-face-wave")}>
              <g ref={bounceL} style={{ opacity: mode === "dots" ? 1 : 0 }}>
                <circle
                  ref={dotL}
                  className="oki-face-dot oki-face-dot-l"
                  cx="50"
                  cy="50"
                  r="11"
                  style={{
                    ...box,
                    transform: "translate(" + -DOT_X + "px, 0px)",
                  }}
                />
              </g>
              <g ref={bounceR} style={{ opacity: mode === "dots" ? 1 : 0 }}>
                <circle
                  ref={dotR}
                  className="oki-face-dot oki-face-dot-r"
                  cx="50"
                  cy="50"
                  r="11"
                  style={{
                    ...box,
                    transform: "translate(" + DOT_X + "px, 0px)",
                  }}
                />
              </g>
              <g ref={bounceC}>
                <circle
                  ref={body}
                  className="oki-face-dot oki-face-dot-c"
                  cx="50"
                  cy="50"
                  r="50"
                  style={{
                    ...box,
                    transform: mode === "dots" ? "scale(" + DOT_SCALE + ")" : "scale(1)",
                  }}
                />
              </g>
            </g>
            <g ref={eyeAmp} style={box}>
              <g ref={eyes} fill={cutColor} style={{ ...box, opacity: mode === "dots" ? 0 : 1 }}>
                <g ref={shapeL} style={box}>
                  <rect ref={lidL} x="27.75" y="33.35" width="13.9" height="33.3" rx="6.95" style={box} />
                </g>
                <g ref={shapeR} style={box}>
                  <rect ref={lidR} x="58.35" y="33.35" width="13.9" height="33.3" rx="6.95" style={box} />
                </g>
              </g>
            </g>
          </g>
        </g>
      </svg>
    </span>
  );
}
