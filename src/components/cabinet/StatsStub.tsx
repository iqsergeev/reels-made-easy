import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Hourglass } from "lucide-react";
import { useT } from "@/lib/cabinet-i18n";

/**
 * Раздел в разработке («Статистика», «В тренде»): плашка «Раздел в разработке. Скоро откроем»
 * по центру видимой области под шапкой, под ней - затемнённое превью содержимого раздела
 * (лёгкий blur, приглушённая прозрачность).
 * Превью неинтерактивное (inert, без кликов), но страница прокручивается, и превью видно целиком.
 * Плашка закреплена (fixed) поверх видимой части прокручиваемой области и центрируется в ней
 * по вертикали и горизонтали, поэтому при прокрутке не двигается. Ниже шапки и меню по слою.
 */
export function StatsStub({
  children,
  testId = "stats-stub",
}: {
  children: ReactNode;
  testId?: string;
}) {
  const t = useT();
  const anchor = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ top: number; left: number; width: number; height: number } | null>(null);
  useLayoutEffect(() => {
    const el = anchor.current;
    if (!el) return;
    let sc: HTMLElement | null = el.parentElement;
    while (sc && sc !== document.body) {
      const oy = getComputedStyle(sc).overflowY;
      if (oy === "auto" || oy === "scroll") break;
      sc = sc.parentElement;
    }
    if (!sc || sc === document.body) sc = document.documentElement;
    const scroller = sc;
    const update = () => {
      const r = scroller.getBoundingClientRect();
      const next = { top: r.top, left: r.left, width: scroller.clientWidth, height: scroller.clientHeight };
      setBox((cur) =>
        cur && cur.top === next.top && cur.left === next.left && cur.width === next.width && cur.height === next.height ? cur : next,
      );
    };
    update();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
    ro?.observe(scroller);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    window.visualViewport?.addEventListener("resize", update);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
      window.visualViewport?.removeEventListener("resize", update);
    };
  }, []);
  return (
    <div ref={anchor} className="relative w-full min-w-0" data-testid={testId}>
      <div
        className="pointer-events-none fixed z-20 flex items-center justify-center px-4"
        data-testid={testId + "-pin"}
        style={
          box
            ? { top: box.top, left: box.left, width: box.width, height: box.height }
            : { inset: 0, visibility: "hidden" }
        }
      >
          <div
            role="status"
            className="flex max-w-full items-center gap-3 rounded-2xl border border-border bg-muted/90 px-5 py-4 text-center text-[15px] font-semibold text-foreground shadow-sm sm:text-base"
            data-testid={testId + "-note"}
          >
            <Hourglass className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="min-w-0">{t.stats.stubTitle}</span>
          </div>
      </div>
      <div
        aria-hidden="true"
        inert
        className="pointer-events-none min-w-0 select-none opacity-60 blur-[1.5px]"
        data-testid={testId + "-preview"}
      >
        {children}
      </div>
    </div>
  );
}
