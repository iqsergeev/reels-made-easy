import { useEffect, useRef, type RefObject } from "react";

export type PingPongState = { pos: number; dir: 1 | -1; pauseLeft: number };

/** Чистый шаг пинг-понга: субпиксельная позиция, разворот у краёв с паузой. */
export function stepPingPong(s: PingPongState, dtMs: number, max: number, speed: number, edgePauseMs: number): PingPongState {
  const dt = Math.min(Math.max(dtMs, 0), 50);
  if (max <= 2) return { pos: 0, dir: 1, pauseLeft: 0 };
  if (s.pauseLeft > 0) return { ...s, pauseLeft: Math.max(0, s.pauseLeft - dt) };
  // мягкое замедление у краёв
  const edgeDist = s.dir === 1 ? max - s.pos : s.pos;
  const ease = Math.max(0.25, Math.min(1, edgeDist / 40));
  let pos = s.pos + s.dir * speed * ease * (dt / 1000);
  if (pos >= max) return { pos: max, dir: -1, pauseLeft: edgePauseMs };
  if (pos <= 0) return { pos: 0, dir: 1, pauseLeft: edgePauseMs };
  return { pos, dir: s.dir, pauseLeft: 0 };
}

/** Медленная бесконечная автопрокрутка туда-обратно. Пауза при наведении/фокусе, скрытой вкладке, вне экрана, reduced-motion. */
export function useSmoothPingPongAutoScroll(ref: RefObject<HTMLElement | null>, opts: { speed?: number; edgePauseMs?: number; resumeDelayMs?: number } = {}) {
  const { speed = 24, edgePauseMs = 800, resumeDelayMs = 3500 } = opts;
  const state = useRef<PingPongState>({ pos: 0, dir: 1, pauseLeft: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof window === "undefined") return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;
    let hovered = false, visible = true, idleUntil = 0, raf = 0, last = 0;
    // Ширина прокрутки кэшируется: чтение scrollWidth на каждом кадре после записи scrollLeft
    // заставляло браузер пересчитывать layout каждый кадр на каждом слайдере.
    let max = el.scrollWidth - el.clientWidth;
    let written = -1;
    state.current.pos = el.scrollLeft;
    const tick = (t: number) => {
      const dt = last ? t - last : 16;
      last = t;
      // Пока прокручивать нечего (контент ещё не разложен или нет ResizeObserver) - перемеряем.
      if (max <= 2) max = el.scrollWidth - el.clientWidth;
      const running = !hovered && visible && !document.hidden && Date.now() >= idleUntil && max > 2;
      if (running) {
        if (Math.abs(el.scrollLeft - state.current.pos) > 2) state.current.pos = el.scrollLeft;
        state.current = stepPingPong(state.current, dt, max, speed, edgePauseMs);
        // Пишем только когда позиция сдвинулась хотя бы на полпикселя.
        if (Math.abs(state.current.pos - written) >= 0.5) {
          el.scrollLeft = state.current.pos;
          written = state.current.pos;
        }
      }
      raf = requestAnimationFrame(tick);
    };
    const enter = () => { hovered = true; };
    const leave = () => { hovered = false; state.current.pos = el.scrollLeft; };
    const manual = () => { idleUntil = Date.now() + resumeDelayMs; state.current.pos = el.scrollLeft; };
    el.addEventListener("mouseenter", enter);
    el.addEventListener("mouseleave", leave);
    el.addEventListener("focusin", enter);
    el.addEventListener("focusout", leave);
    el.addEventListener("wheel", manual, { passive: true });
    el.addEventListener("touchmove", manual, { passive: true });
    const io = typeof IntersectionObserver !== "undefined" ? new IntersectionObserver((e) => { visible = e[0]?.isIntersecting ?? true; }) : null;
    io?.observe(el);
    const remeasure = () => { max = el.scrollWidth - el.clientWidth; };
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(remeasure) : null;
    ro?.observe(el);
    for (const child of Array.from(el.children)) ro?.observe(child);
    const mo = typeof MutationObserver !== "undefined" && ro ? new MutationObserver(() => {
      for (const child of Array.from(el.children)) ro.observe(child);
      remeasure();
    }) : null;
    mo?.observe(el, { childList: true });
    window.addEventListener("resize", remeasure);
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      io?.disconnect();
      ro?.disconnect();
      mo?.disconnect();
      window.removeEventListener("resize", remeasure);
      el.removeEventListener("mouseenter", enter);
      el.removeEventListener("mouseleave", leave);
      el.removeEventListener("focusin", enter);
      el.removeEventListener("focusout", leave);
      el.removeEventListener("wheel", manual);
      el.removeEventListener("touchmove", manual);
    };
  }, [ref, speed, edgePauseMs, resumeDelayMs]);
  return { pauseForManual: () => { const el = ref.current; if (el) state.current.pos = el.scrollLeft; } };
}
