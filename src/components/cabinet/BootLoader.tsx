import { useEffect, useRef, useState } from "react";
import { Wordmark } from "@/components/Wordmark";
import { useLang } from "@/lib/i18n";
import {
  BOOT_LOADER_LINES,
  bootLoaderText,
  bootLoaderVisible,
  initialBootLoaderState,
  prefersReducedMotion,
  stepBootLoader,
  type BootLoaderState,
} from "@/lib/boot-loader";

const DONE = "boot-loader-done";

function shellLoader(): HTMLElement | null {
  if (typeof document === "undefined") return null;
  return document.getElementById("boot-loader");
}

function hideShellLoader() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(DONE));
  shellLoader()?.remove();
}

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => prefersReducedMotion());
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mq) return;
    const onChange = () => setReduced(mq.matches);
    if (typeof mq.addEventListener === "function") mq.addEventListener("change", onChange);
    else mq.addListener?.(onChange);
    return () => {
      if (typeof mq.removeEventListener === "function") mq.removeEventListener("change", onChange);
      else mq.removeListener?.(onChange);
    };
  }, []);
  return reduced;
}

function snapshot(state: BootLoaderState, lines: readonly string[], reduced: boolean) {
  const visible = bootLoaderVisible(state);
  const text = bootLoaderText(lines, state);
  const full = visible && (reduced || state.phase === "hold");
  return { visible, text, announce: full ? text : "", caret: visible && !reduced };
}

/** Экран загрузки кабинета: логотип и печать строк о возможностях сервиса. */
export function BootLoader() {
  const [skip] = useState(() => Boolean(shellLoader()));

  useEffect(
    () => () => {
      hideShellLoader();
    },
    [],
  );

  if (skip) return null;
  return <BootLoaderView />;
}

/** Видимая часть: для тестов и если HTML-оболочка уже снята (переход изнутри сайта). */
export function BootLoaderView({ reducedMotion }: { reducedMotion?: boolean }) {
  const { lang } = useLang();
  const lines = BOOT_LOADER_LINES[lang];
  const reducedHook = useReducedMotion();
  const reduced = reducedMotion ?? reducedHook;
  const stateRef = useRef(initialBootLoaderState());
  const [view, setView] = useState(() => snapshot(stateRef.current, lines, reduced));

  useEffect(() => {
    let last = typeof performance !== "undefined" ? performance.now() : Date.now();
    let raf = 0;
    const tick = (now: number) => {
      const prev = stateRef.current;
      const next = stepBootLoader(prev, now - last, lines, reduced);
      last = now;
      stateRef.current = next;
      if (next.index !== prev.index || next.chars !== prev.chars || next.phase !== prev.phase) {
        setView(snapshot(next, lines, reduced));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [lines, reduced]);

  return (
    <div
      id="boot-loader"
      data-testid="boot-loader"
      className={view.visible ? "boot-loader-visible" : undefined}
      aria-hidden={!view.visible}
    >
      <div className="boot-loader-brand">
        <Wordmark />
      </div>
      <div className="boot-loader-linebox">
        <span id="boot-loader-line">{view.text}</span>
        {view.caret ? <span className="boot-loader-caret" aria-hidden="true" /> : null}
      </div>
      <p className="boot-loader-sr" role="status" aria-live="polite">
        {view.announce}
      </p>
    </div>
  );
}
