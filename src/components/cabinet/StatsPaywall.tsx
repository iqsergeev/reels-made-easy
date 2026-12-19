import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/cabinet-i18n";

/**
 * Пейволл раздела «Статистика» без активной подписки:
 * под карточкой - затемнённое неинтерактивное превью текущей вёрстки раздела,
 * поверх по центру видимой области - строгая монохромная карточка с кнопкой оформления подписки.
 */
export function StatsPaywall({
  children,
  onSubscribe,
  testId = "stats-paywall",
}: {
  children: ReactNode;
  onSubscribe: () => void;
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
      const top = Math.max(0, r.top);
      const height = Math.min(scroller.clientHeight, window.innerHeight - top);
      const next = { top, left: Math.max(0, r.left), width: Math.min(scroller.clientWidth, window.innerWidth), height };
      setBox((cur) =>
        cur &&
        cur.top === next.top &&
        cur.left === next.left &&
        cur.width === next.width &&
        cur.height === next.height
          ? cur
          : next,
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
          role="region"
          aria-label={t.stats.paywallTitle}
          className="pointer-events-auto w-full max-w-[420px] rounded-2xl border border-border bg-card/95 p-5 text-center shadow-sm backdrop-blur-sm"
          data-testid={testId + "-card"}
        >
          <div className="mx-auto flex size-10 items-center justify-center rounded-full border border-border bg-muted text-muted-foreground">
            <Lock className="size-4" aria-hidden="true" />
          </div>
          <h2 className="mt-3 text-[17px] font-semibold text-foreground">{t.stats.paywallTitle}</h2>
          <p className="mt-2 text-[14px] leading-relaxed text-muted-foreground">{t.stats.paywallText}</p>
          <Button
            className="mt-4 w-full sm:w-auto"
            onClick={onSubscribe}
            data-testid={testId + "-subscribe"}
          >
            {t.stats.paywallCta}
          </Button>
        </div>
      </div>
      <div
        aria-hidden="true"
        inert
        className="pointer-events-none min-w-0 select-none opacity-55 blur-[1.5px]"
        data-testid={testId + "-preview"}
      >
        {children}
      </div>
    </div>
  );
}
