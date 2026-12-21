import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Макет: эффект печатной машинки для текста OKI. Посимвольно, ~13 мс на символ, мигающая каретка во время печати.
 * Полный текст всегда лежит в скрытом (для дикторов и тестов) узле; видимая часть - копия, в которой текстовые узлы
 * открываются по одному символу, поэтому разметка (ссылки, жирный) остаётся целой.
 * prefers-reduced-motion или enabled=false - текст сразу целиком.
 */
export const OKI_TYPEWRITER_MS = 13; // 1.484: было 20 мс (1.459: 30 мс) - печать ещё в 1,5 раза быстрее

function reduced(): boolean {
  return (
    typeof window !== "undefined" &&
    !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}

export function OkiTypewriter({
  children,
  enabled = true,
  ms = OKI_TYPEWRITER_MS,
  delay = 0,
  className,
  testId,
  onProgress,
  onDone,
}: {
  children: ReactNode;
  enabled?: boolean;
  ms?: number;
  delay?: number;
  className?: string;
  testId?: string;
  onProgress?: (caret: HTMLElement | null) => void;
  onDone?: () => void;
}) {
  const src = useRef<HTMLSpanElement>(null);
  const view = useRef<HTMLSpanElement>(null);
  const [run, setRun] = useState(false);
  const [done, setDone] = useState(!enabled);
  const progressCb = useRef(onProgress);
  progressCb.current = onProgress;
  const doneCb = useRef(onDone);
  doneCb.current = onDone;

  useLayoutEffect(() => {
    if (!enabled || reduced()) {
      setDone(true);
      doneCb.current?.();
      return;
    }
    setRun(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!run || done) return;
    const from = src.current;
    const to = view.current;
    if (!from || !to) return;
    to.replaceChildren(...Array.from(from.childNodes).map((n) => n.cloneNode(true)));
    const nodes: { node: Text; full: string }[] = [];
    const walker = document.createTreeWalker(to, NodeFilter.SHOW_TEXT);
    let n: Node | null;
    while ((n = walker.nextNode())) nodes.push({ node: n as Text, full: (n as Text).data });
    const total = nodes.reduce((s, x) => s + Array.from(x.full).length, 0);
    const chars = nodes.map((x) => Array.from(x.full));
    nodes.forEach((x) => (x.node.data = ""));
    const caret = document.createElement("span");
    caret.className = "oki-tw-caret";
    caret.setAttribute("aria-hidden", "true");
    let shown = 0;
    let timer = 0;
    const paint = () => {
      let left = shown;
      nodes.forEach((x, i) => {
        const take = Math.max(0, Math.min(chars[i]!.length, left));
        const v = chars[i]!.slice(0, take).join("");
        if (x.node.data !== v) x.node.data = v;
        left -= chars[i]!.length;
        if (take > 0 && take === chars[i]!.length) {
          // каретка после последнего открытого узла
        }
      });
      // Ставим каретку сразу после последнего показанного символа.
      let rest = shown;
      let placed = false;
      for (let i = 0; i < nodes.length; i++) {
        const len = chars[i]!.length;
        if (rest <= len && (rest > 0 || i === 0)) {
          nodes[i]!.node.parentNode?.insertBefore(caret, nodes[i]!.node.nextSibling);
          placed = true;
          break;
        }
        rest -= len;
      }
      if (!placed) {
        const last = nodes[nodes.length - 1];
        if (last) last.node.parentNode?.insertBefore(caret, last.node.nextSibling);
        else to.appendChild(caret);
      }
      progressCb.current?.(caret);
    };
    paint();
    const start = window.setTimeout(() => {
      timer = window.setInterval(() => {
        shown += 1;
        paint();
        if (shown >= total) {
          window.clearInterval(timer);
          caret.remove();
          setDone(true);
          doneCb.current?.();
        }
      }, ms);
    }, delay);
    return () => {
      window.clearTimeout(start);
      window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run]);

  const typing = run && !done;
  return (
    <span
      className={cn("oki-tw", typing && "grid", className)}
      data-testid={testId}
      data-typing={typing ? "true" : "false"}
    >
      {/* Пока печатаем, полный текст остаётся невидимым в той же ячейке сетки: место под него занято, ничего не прыгает. */}
      <span
        ref={src}
        className={typing ? "sr-only" : undefined}
        style={
          typing
            ? {
                position: "static",
                gridArea: "1 / 1",
                width: "auto",
                height: "auto",
                margin: 0,
                overflow: "visible",
                clipPath: "none",
                visibility: "hidden",
                whiteSpace: "normal",
              }
            : undefined
        }
      >
        {children}
      </span>
      {typing && <span ref={view} aria-hidden="true" style={{ gridArea: "1 / 1" }} />}
    </span>
  );
}
