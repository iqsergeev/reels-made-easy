import { useEffect, useId, useRef, useState } from "react";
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
 * Живое лицо OKI по видео-референсу владельца.
 * Покой: белый круг и два глаза-капсулы, взгляд резко перескакивает раз в 1-2 с (пружина с перелётом),
 * в стороны и по диагонали глаза поворачиваются примерно на 30°, моргание короче 0.2 с, иногда прищур.
 * Слушает / думает: глаза сжимаются в черты, круг как жидкость растягивается и делится на три точки,
 * по точкам слева направо идёт яркая волна. Обратно - точки сливаются в круг, глаза сначала черты, потом капсулы.
 * Анимируются только transform и opacity, размер блока фиксирован - вокруг ничего не прыгает.
 * prefers-reduced-motion: только моргание, без перескоков взгляда, морфа и волны.
 *
 * Пульс в такт речи (проп pulse): уровень звука сглаживается (быстрая атака, медленный спад), лицо мягко
 * «дышит» (масштаб до +12%, лёгкое сплющивание, глаза чуть шире, свечение), а три точки подпрыгивают волной.
 * pulse="live" - настоящий уровень (level или levelSource), в состоянии «думает» - мягкий синтетический пульс;
 * pulse="demo" - всё синтетическое (лендинг). Без prefers-reduced-motion. Пишем только transform и filter, без перерисовки React.
 */
export type OkiFaceState = "idle" | "listening" | "thinking" | "typing" | "speaking";

type Mode = "face" | "dots";

export function okiFaceMode(state: OkiFaceState): Mode {
  return state === "idle" || state === "speaking" ? "face" : "dots";
}

type Gaze = { x: number; y: number; rot: number; sx: number; sy: number; hx: number; hy: number };

/** Взгляды из референса: центр, вверх-вправо, вниз-вправо, влево, вниз-влево, вверх-влево, вверх с прищуром. */
const GAZES: Record<string, Gaze> = {
  center: { x: 0, y: 0, rot: 0, sx: 1, sy: 1, hx: 0, hy: 0 },
  upRight: { x: 15, y: -17, rot: -30, sx: 0.9, sy: 0.9, hx: 3, hy: -3 },
  downRight: { x: 14, y: 16, rot: 30, sx: 0.95, sy: 0.85, hx: 3, hy: 3 },
  left: { x: -17, y: 3, rot: 0, sx: 1.25, sy: 0.6, hx: -4, hy: 0 },
  downLeft: { x: -13, y: 17, rot: -30, sx: 1.2, sy: 0.65, hx: -3, hy: 3 },
  upLeft: { x: -13, y: -15, rot: 30, sx: 0.9, sy: 0.9, hx: -3, hy: -3 },
  squintUp: { x: 3, y: -21, rot: 0, sx: 1.45, sy: 0.3, hx: 1, hy: -3 },
};
const IDLE_ORDER = ["upRight", "downRight", "left", "center", "downLeft", "upLeft", "center", "squintUp", "center"];
const SPEAK_ORDER = ["center", "upRight", "center", "left", "center", "downRight"];

const SPRING = "cubic-bezier(0.34, 1.56, 0.64, 1)";
const EASE = "cubic-bezier(0.65, 0, 0.35, 1)";
const MORPH_MS = 460;
const DOT_SCALE = 0.24;
const DOT_X = 36;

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
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const gooId = `oki-goo-${uid}`;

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
    const all = [body.current, dotL.current, dotR.current, eyes.current, lidL.current, lidR.current, head.current];
    const cancelAll = () => {
      for (const el of all) el?.getAnimations?.().forEach((a) => a.cancel());
    };
    const instant = prev === null || prev === mode || reduce || prefersReduced();
    const timers: number[] = [];
    if (instant) {
      cancelAll();
      white.current?.removeAttribute("filter");
      setVisual(mode);
      if (mode === "dots") {
        setT(head.current, "translate(0px, 0px)", "none");
        setT(body.current, `scale(${DOT_SCALE})`, "none");
        setT(dotL.current, `translate(${-DOT_X}px, 0px) scale(1)`, "none");
        setT(dotR.current, `translate(${DOT_X}px, 0px) scale(1)`, "none");
        if (eyes.current) eyes.current.style.opacity = "0";
      } else {
        setT(body.current, "scale(1)", "none");
        setT(dotL.current, "translate(0px, 0px) scale(0.3)", "none");
        setT(dotR.current, "translate(0px, 0px) scale(0.3)", "none");
        if (eyes.current) eyes.current.style.opacity = "1";
      }
      return;
    }
    cancelAll();
    // Капля: на время морфа белый слой идёт через фильтр «жидкости», точки во время морфа яркие.
    white.current?.setAttribute("filter", `url(#${gooId})`);
    setVisual("morph");
    if (mode === "dots") {
      setT(head.current, "translate(0px, 0px)", `transform 200ms ${EASE}`);
      // Глаза сжимаются в черты и пропадают.
      for (const lid of [lidL.current, lidR.current]) {
        anim(lid, [{ transform: "scale(1, 1)" }, { transform: "scale(1.2, 0.12)" }], 140, "ease-in");
      }
      anim(eyes.current, [{ opacity: 1 }, { opacity: 1, offset: 0.55 }, { opacity: 0 }], 220, "linear");
      anim(
        body.current,
        [
          { transform: "scale(1, 1)" },
          { transform: "scale(1.18, 0.78)", offset: 0.35 },
          { transform: "scale(0.62, 0.5)", offset: 0.68 },
          { transform: `scale(${DOT_SCALE})` },
        ],
        MORPH_MS,
      );
      for (const [el, dir] of [
        [dotL.current, -1],
        [dotR.current, 1],
      ] as const) {
        anim(
          el,
          [
            { transform: "translate(0px, 0px) scale(0.3)" },
            { transform: `translate(${dir * 14}px, 0px) scale(0.6)`, offset: 0.35 },
            { transform: `translate(${dir * 30}px, 0px) scale(0.9)`, offset: 0.7 },
            { transform: `translate(${dir * DOT_X}px, 0px) scale(1)` },
          ],
          MORPH_MS,
        );
      }
      timers.push(
        window.setTimeout(() => {
          white.current?.removeAttribute("filter");
          setVisual("dots");
          if (eyes.current) eyes.current.style.opacity = "0";
          setT(body.current, `scale(${DOT_SCALE})`, "none");
          setT(dotL.current, `translate(${-DOT_X}px, 0px) scale(1)`, "none");
          setT(dotR.current, `translate(${DOT_X}px, 0px) scale(1)`, "none");
          for (const el of all) el?.getAnimations?.().forEach((a) => a.cancel());
        }, MORPH_MS + 20),
      );
    } else {
      // Точки сливаются обратно в круг; глаза появляются сначала чертами (прищур), потом раскрываются.
      setT(eyes.current, "translate(0px, 0px) rotate(0deg)", "none");
      setT(shapeL.current, "scale(1, 1)", "none");
      setT(shapeR.current, "scale(1, 1)", "none");
      anim(
        body.current,
        [
          { transform: `scale(${DOT_SCALE})` },
          { transform: "scale(0.62, 0.5)", offset: 0.32 },
          { transform: "scale(1.16, 0.82)", offset: 0.66 },
          { transform: "scale(1, 1)" },
        ],
        MORPH_MS,
      );
      for (const [el, dir] of [
        [dotL.current, -1],
        [dotR.current, 1],
      ] as const) {
        anim(
          el,
          [
            { transform: `translate(${dir * DOT_X}px, 0px) scale(1)` },
            { transform: `translate(${dir * 22}px, 0px) scale(0.85)`, offset: 0.35 },
            { transform: "translate(0px, 0px) scale(0.3)" },
          ],
          MORPH_MS * 0.8,
        );
      }
      for (const lid of [lidL.current, lidR.current]) {
        anim(
          lid,
          [
            { transform: "scale(1.25, 0.14)" },
            { transform: "scale(1.25, 0.14)", offset: 0.55 },
            { transform: "scale(1, 1)" },
          ],
          MORPH_MS + 260,
          SPRING,
        );
      }
      anim(
        eyes.current,
        [{ opacity: 0 }, { opacity: 0, offset: 0.45 }, { opacity: 1, offset: 0.62 }, { opacity: 1 }],
        MORPH_MS + 120,
        "linear",
      );
      timers.push(
        window.setTimeout(() => {
          white.current?.removeAttribute("filter");
          setVisual("face");
          setT(body.current, "scale(1)", "none");
          setT(dotL.current, "translate(0px, 0px) scale(0.3)", "none");
          setT(dotR.current, "translate(0px, 0px) scale(0.3)", "none");
          if (eyes.current) eyes.current.style.opacity = "1";
          for (const el of [body.current, dotL.current, dotR.current, eyes.current]) {
            el?.getAnimations?.().forEach((a) => a.cancel());
          }
        }, MORPH_MS + 20),
        window.setTimeout(() => {
          for (const el of [lidL.current, lidR.current]) el?.getAnimations?.().forEach((a) => a.cancel());
        }, MORPH_MS + 300),
      );
    }
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [mode, reduce, gooId]);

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

  // Покой: перескоки взгляда, моргание, прищур. При reduced motion - только моргание.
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
      for (const lid of lids()) setT(lid, "scale(1.15, 0.1)", "transform 80ms ease-in");
      later(() => {
        for (const lid of lids()) setT(lid, "scale(1, 1)", "transform 90ms ease-out");
      }, 90);
    };
    const look = (g: Gaze) => {
      const tr = `transform 260ms ${SPRING}`;
      setT(eyes.current, `translate(${g.x}px, ${g.y}px) rotate(${g.rot}deg)`, tr);
      setT(shapeL.current, `scale(${g.sx}, ${g.sy})`, tr);
      setT(shapeR.current, `scale(${g.sx}, ${g.sy})`, tr);
      setT(head.current, `translate(${g.hx}px, ${g.hy}px)`, tr);
    };
    const reduced = reduce || prefersReduced();
    const speaking = state === "speaking";
    if (reduced) {
      look(GAZES["center"]!);
      const loop = () => {
        blink();
        later(loop, 3200 + Math.random() * 2200);
      };
      later(loop, 1800);
    } else {
      const order = speaking ? SPEAK_ORDER : IDLE_ORDER;
      let i = 0;
      const step = () => {
        if (!(typeof document !== "undefined" && document.hidden)) {
          const g = GAZES[order[i % order.length]!]!;
          i += 1;
          look(g);
          // Моргание после части перескоков; в речи моргает чаще.
          if (Math.random() < (speaking ? 0.55 : 0.3)) later(blink, 320 + Math.random() * 300);
        }
        later(step, (speaking ? 900 : 1000) + Math.random() * 900);
      };
      // После возврата из точек - сначала пауза и моргание, дальше взгляды.
      later(blink, 700);
      later(step, 1100);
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
        <defs>
          <filter id={gooId} x="-30" y="-30" width="160" height="160" filterUnits="userSpaceOnUse">
            <feGaussianBlur in="SourceGraphic" stdDeviation="6" result="b" />
            <feColorMatrix in="b" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 20 -8" />
          </filter>
        </defs>
        <g ref={pulseG} style={{ transformBox: "view-box", transformOrigin: "50% 50%" }}>
          <g ref={head} style={{ ...box, willChange: "transform" }}>
            <g ref={white} fill={fillColor} className={cn(visual === "dots" && "oki-face-wave")}>
              <g ref={bounceL}>
                <circle
                  ref={dotL}
                  className="oki-face-dot oki-face-dot-l"
                  cx="50"
                  cy="50"
                  r="12"
                  style={{
                    ...box,
                    transform: mode === "dots" ? `translate(${-DOT_X}px, 0px)` : "scale(0.3)",
                  }}
                />
              </g>
              <g ref={bounceR}>
                <circle
                  ref={dotR}
                  className="oki-face-dot oki-face-dot-r"
                  cx="50"
                  cy="50"
                  r="12"
                  style={{
                    ...box,
                    transform: mode === "dots" ? `translate(${DOT_X}px, 0px)` : "scale(0.3)",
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
                    transform: mode === "dots" ? `scale(${DOT_SCALE})` : "scale(1)",
                  }}
                />
              </g>
            </g>
            <g ref={eyeAmp} style={box}>
              <g ref={eyes} fill={cutColor} style={{ ...box, opacity: mode === "dots" ? 0 : 1 }}>
                <g ref={shapeL} style={box}>
                  <rect ref={lidL} x="31" y="33" width="12" height="28" rx="6" style={box} />
                </g>
                <g ref={shapeR} style={box}>
                  <rect ref={lidR} x="57" y="33" width="12" height="28" rx="6" style={box} />
                </g>
              </g>
            </g>
          </g>
        </g>
      </svg>
    </span>
  );
}
