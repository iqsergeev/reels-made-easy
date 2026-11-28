import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { LandingMedia } from "@/components/landing/LandingMedia";
import { useContent } from "@/lib/landing-content";
import { cn } from "@/lib/utils";

/** Скриншоты разделов кабинета (public/landing-slider/*.webp, 540x1080) в том же порядке, что и tourSlides. */
const SHOTS = [
  "chat",
  "unpack",
  "studio",
  "library",
  "mediaplan",
  "stats",
  "socials",
  "referral",
] as const;

/** «Обычный **жирный** обычный» - без dangerouslySetInnerHTML. */
function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split("**").map((part, i) =>
        i % 2 ? (
          <b key={i} className="font-semibold text-foreground">
            {part}
          </b>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Блок-слайдер «Весь кабинет»: вкладки по разделам, счётчик, описание и скриншот раздела в рамке телефона.
 * Все слайды лежат в одной ячейке сетки, поэтому высота блока равна самому высокому слайду и не меняется
 * при переключении. Смена - тапом по вкладке, стрелками на компьютере и свайпом (touch-action: pan-y -
 * вертикальная прокрутка страницы не страдает).
 */
export function CabinetTour() {
  const c = useContent();
  const slides = c.tourSlides;
  const total = slides.length;
  const [active, setActive] = useState(0);
  const rowRef = useRef<HTMLDivElement>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);

  const go = useCallback((i: number) => setActive(Math.min(total - 1, Math.max(0, i))), [total]);

  // Докручиваем ряд вкладок так, чтобы активная была по центру. scrollTo самого ряда, а не scrollIntoView,
  // чтобы страница не прыгала по вертикали.
  useEffect(() => {
    const row = rowRef.current;
    const tab = row?.querySelector<HTMLElement>(`[data-tour-tab="${active}"]`);
    if (!row || !tab) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    row.scrollTo({
      left: tab.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2,
      behavior: reduce ? "auto" : "smooth",
    });
  }, [active]);

  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    swipe.current = { x: e.clientX, y: e.clientY };
  };
  const onPointerUp = (e: PointerEvent) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) go(active + (dx < 0 ? 1 : -1));
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const next =
      e.key === "ArrowRight"
        ? active + 1
        : e.key === "ArrowLeft"
          ? active - 1
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? total - 1
              : null;
    if (next === null) return;
    e.preventDefault();
    const i = Math.min(total - 1, Math.max(0, next));
    go(i);
    rowRef.current
      ?.querySelector<HTMLElement>(`[data-tour-tab="${i}"]`)
      ?.focus({ preventScroll: true });
  };

  return (
    <section
      id="tour"
      className="mx-auto max-w-6xl scroll-mt-10 px-5 py-16"
      aria-roledescription="carousel"
      aria-label={c.tourAria}
    >
      <p className="eyebrow">{c.tourEyebrow}</p>
      <h2 className="mt-4 max-w-3xl text-3xl font-bold leading-tight sm:text-4xl">
        <span className="text-muted-foreground">{c.tourTitle[0]}</span>
        {c.tourTitle[1]}
      </h2>

      {/* Вкладки: ряд прокручивается без полосы, на широком экране все умещаются. */}
      <div
        ref={rowRef}
        role="tablist"
        aria-label={c.tourAria}
        onKeyDown={onKeyDown}
        className="relative -mx-5 mt-8 flex gap-1 overflow-x-auto px-5 pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:mx-0 md:flex-wrap md:overflow-visible md:px-0"
      >
        {slides.map((s, i) => {
          const on = i === active;
          return (
            <button
              key={s.tab}
              type="button"
              role="tab"
              id={`tour-tab-${i}`}
              aria-selected={on}
              aria-controls={`tour-slide-${i}`}
              tabIndex={on ? 0 : -1}
              data-tour-tab={i}
              onClick={() => go(i)}
              className={cn(
                "flex min-h-11 shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full px-4 text-sm transition-colors duration-300",
                on
                  ? "bg-foreground font-semibold text-background"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <span
                className={cn(
                  "tabular-nums transition-colors duration-300",
                  on ? "text-background/60" : "text-muted-foreground/50",
                )}
              >
                {pad(i + 1)}
              </span>
              {s.tab}
            </button>
          );
        })}
      </div>

      {/* Слайды в одной ячейке сетки: высота = самый высокий слайд, при смене не меняется. */}
      <div
        className="mt-6 touch-pan-y select-none md:mt-10"
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => (swipe.current = null)}
      >
        <div className="grid overflow-hidden [&>*]:col-start-1 [&>*]:row-start-1">
          {slides.map((s, i) => {
            const on = i === active;
            return (
              <div
                key={s.tab}
                id={`tour-slide-${i}`}
                role="tabpanel"
                aria-labelledby={`tour-tab-${i}`}
                aria-hidden={!on}
                className={cn(
                  "grid content-start gap-6 transition-[opacity,transform] duration-[350ms] ease-out motion-reduce:transition-none md:grid-cols-[minmax(0,30rem)_auto] md:items-center md:justify-center md:gap-24",
                  on ? "translate-x-0 opacity-100" : "pointer-events-none opacity-0",
                  i < active && "-translate-x-8",
                  i > active && "translate-x-8",
                )}
              >
                <div>
                  <p className="font-display text-sm font-semibold tabular-nums text-muted-foreground">
                    <span className="text-foreground">{pad(i + 1)}</span> / {pad(total)}
                  </p>
                  <p className="mt-3 text-base leading-relaxed text-muted-foreground md:text-xl md:leading-relaxed">
                    <Rich text={s.text} />
                  </p>
                </div>
                <LandingMedia
                  ratio="1/2"
                  className="mx-auto w-[min(17rem,72vw)] rounded-[2.25rem] border-[6px] border-[#1c1c1e] bg-[#1c1c1e] shadow-soft ring-1 ring-white/15 md:mx-0 md:w-80"
                >
                  <img
                    src={`/landing-slider/${SHOTS[i]}.webp`}
                    alt={c.tourShotAlt(s.tab)}
                    width={540}
                    height={1080}
                    loading="lazy"
                    decoding="async"
                    draggable={false}
                    className="rounded-[1.7rem]"
                  />
                </LandingMedia>
              </div>
            );
          })}
        </div>
      </div>

      {/* Стрелки - только на компьютере, на телефоне листают свайпом и вкладками. */}
      <div className="mt-6 hidden gap-2 md:flex">
        {[
          { d: -1, Icon: ChevronLeft, label: c.tourPrev },
          { d: 1, Icon: ChevronRight, label: c.tourNext },
        ].map(({ d, Icon, label }) => (
          <button
            key={d}
            type="button"
            aria-label={label}
            disabled={active + d < 0 || active + d > total - 1}
            onClick={() => go(active + d)}
            className="flex size-11 cursor-pointer items-center justify-center rounded-full border border-border text-foreground transition-colors hover:bg-card disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent"
          >
            <Icon className="size-5" aria-hidden="true" />
          </button>
        ))}
      </div>
    </section>
  );
}
