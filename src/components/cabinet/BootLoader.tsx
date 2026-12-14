import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouterState } from "@tanstack/react-router";
import { Wordmark } from "@/components/Wordmark";
import { useLang } from "@/lib/i18n";
import {
  BOOT_LOADER_BRAND,
  visibleBootLoaderLines,
  BOOT_LOADER_MAX_MS,
  BOOT_LOADER_TIMING,
  bootLoaderText,
  bootPending,
  bootPendingSince,
  holdBoot,
  isCabinetPath,
  releaseBoot,
  subscribeBootGate,
  type BootLoaderShellInfo,
  bootLoaderVisible,
  hideBootLoaderElement,
  initialBootLoaderState,
  prefersReducedMotion,
  stepBootLoader,
  type BootLoaderState,
} from "@/lib/boot-loader";

/** Заставка HTML-оболочки ещё на экране (её печатает скрипт до загрузки React). */
function shellInfo(): BootLoaderShellInfo | null {
  if (typeof window === "undefined") return null;
  // Узел оболочки может пропасть при повторной отрисовке React - берём последнее, что он напечатал.
  return window.__bootLoaderShell ?? null;
}

/** С какого места продолжить печать, чтобы смена HTML-заставки на React была незаметной. */
export function seedFromShell(info: BootLoaderShellInfo | null, now: number): BootLoaderState | undefined {
  if (!info) return undefined;
  if (info.visible) {
    return { index: info.index, chars: info.chars, phase: info.phase === "delay" ? "typing" : info.phase, wait: 0 };
  }
  const left = Math.max(0, BOOT_LOADER_TIMING.showDelayMs - (now - info.start));
  return { index: 0, chars: 0, phase: "delay", wait: left };
}

function nowMs(): number {
  return typeof performance !== "undefined" && performance.now ? performance.now() : Date.now();
}

function useBootPending(): boolean {
  return useSyncExternalStore(subscribeBootGate, bootPending, () => false);
}

/**
 * Одна заставка на всё приложение: стоит поверх всего, пока кабинет держит загрузку
 * (вход, данные кабинета и чата, первая отрисовка). HTML-заставку сменяет без мигания,
 * продолжая ту же строку; на других страницах не показывается. Страховка - 20 секунд.
 */
export function BootGate() {
  const pending = useBootPending();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const onCabinet = isCabinetPath(pathname);

  useEffect(() => {
    if (!onCabinet && bootPending()) releaseBoot();
  }, [onCabinet]);

  useEffect(() => {
    if (!pending) return;
    const left = Math.max(0, BOOT_LOADER_MAX_MS - (nowMs() - bootPendingSince()));
    const id = window.setTimeout(() => {
      console.warn("boot loader: safety timeout");
      releaseBoot();
    }, left);
    return () => window.clearTimeout(id);
  }, [pending]);

  useEffect(() => {
    if (!pending) hideBootLoaderElement(document.getElementById("boot-loader"));
  }, [pending]);

  if (!pending || !onCabinet) return null;
  return <GateView />;
}

function GateView() {
  const [initial] = useState(() => seedFromShell(shellInfo(), nowMs()));
  useEffect(() => {
    // React-заставка уже нарисована поверх - HTML-заставку можно убрать.
    const id = requestAnimationFrame(() => {
      window.dispatchEvent(new Event("boot-loader-done"));
      hideBootLoaderElement(document.getElementById("boot-loader"));
    });
    return () => cancelAnimationFrame(id);
  }, []);
  return <BootLoaderView initial={initial} />;
}

/** Ожидание маршрута кабинета (проверка входа): держит заставку, сама ничего не рисует. */
export function BootHold() {
  useLayoutEffectSafe(() => {
    holdBoot();
  }, []);
  return null;
}

const useLayoutEffectSafe = typeof window === "undefined" ? useEffect : useLayoutEffect;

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

/** Видимая часть: для тестов и если HTML-оболочка уже снята (переход изнутри сайта). */
export function BootLoaderView({
  reducedMotion,
  initial,
}: {
  reducedMotion?: boolean;
  /** Продолжить с этого места (после HTML-заставки). */
  initial?: BootLoaderState | undefined;
}) {
  const { lang } = useLang();
  const lines = visibleBootLoaderLines(lang);
  const reducedHook = useReducedMotion();
  const reduced = reducedMotion ?? reducedHook;
  const stateRef = useRef(initial ?? initialBootLoaderState());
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
      id="boot-loader-react"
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

/** Стабильная разметка в HTML-оболочке: скрипт только печатает в уже существующие узлы. */
export function BootLoaderShell({ lang }: { lang: "ru" | "en" }) {
  const brand = BOOT_LOADER_BRAND[lang].replace(" ", "\u00a0");
  return (
    <div id="boot-loader" hidden data-testid="boot-loader" suppressHydrationWarning>
      <div className="boot-loader-brand" suppressHydrationWarning>
        {brand}
        <i>.</i>
      </div>
      <div className="boot-loader-linebox">
        {/* Текст в эти узлы печатает скрипт до загрузки React. Дети отданы через innerHTML, и React их при гидратации не сверяет: иначе при медленной загрузке (скрипт уже напечатал строку) выходила ошибка #418. */}
        <span id="boot-loader-line" suppressHydrationWarning dangerouslySetInnerHTML={{ __html: "" }} />
        <span id="boot-loader-caret" className="boot-loader-caret" aria-hidden="true" suppressHydrationWarning />
      </div>
      <p
        className="boot-loader-sr"
        id="boot-loader-status"
        role="status"
        aria-live="polite"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: "" }}
      />
    </div>
  );
}
