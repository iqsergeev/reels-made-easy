import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { LandingMedia } from "@/components/landing/LandingMedia";
import { LANDING_SLIDER_SHOTS, landingSliderShotForLang, landingSliderSrc } from "@/lib/landing-slider";
import { useLang } from "@/lib/i18n";
import { useContent, visibleTourSlides } from "@/lib/landing-content";
import { cn } from "@/lib/utils";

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
 * Высота блока - видимая область между закреплённой шапкой и нижней кнопкой «Начать бесплатно».
 * Блок прилипает под шапкой (scroll-mt), поэтому высота = экран минус шапка, а снизу отступ под кнопку.
 * Раньше стояло h-[100svh] вместе с py-4: twMerge не склеивает py с pt/pb, py-4 перебивал отступы,
 * и низ телефона уходил под кнопку и за край экрана.
 */
const TOUR_HEIGHT =
  "box-border h-[calc(100svh-var(--landing-header-height))] max-h-[calc(100svh-var(--landing-header-height))] min-h-[calc(100svh-var(--landing-header-height))] pt-3 pb-[calc(var(--landing-cta-height)+0.5rem)] sm:pt-4";


/**
 * Блок-слайдер «Весь кабинет»: вкладки по разделам, счётчик, описание и скриншот раздела в рамке телефона.
 * Высота блока равна видимой области между шапкой и нижней кнопкой, поэтому он целиком помещается
 * на один экран. На широком экране заголовок, вкладки и текст слева от края, телефон справа
 * на всю высоту блока - без пустой колонки. Смена - тапом, стрелками и свайпом (touch-action: pan-y).
 */
export function CabinetTour() {
  const c = useContent();
  const { lang } = useLang();
  const slides = visibleTourSlides(c);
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

  const slideMotion = (i: number) => {
    const on = i === active;
    return cn(
      "transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none",
      on ? "translate-x-0 opacity-100" : "pointer-events-none opacity-0",
      i < active && "-translate-x-6",
      i > active && "translate-x-6",
    );
  };

  return (
    <section
      id="tour"
      className={cn(
        "cabinet-tour mx-auto grid w-full max-w-6xl scroll-mt-[var(--landing-header-height)] grid-cols-1 grid-rows-[auto_minmax(10rem,1fr)] gap-y-3 overflow-hidden px-5",
        "md:grid-cols-[minmax(0,1fr)_minmax(0,40%)] md:grid-rows-[minmax(0,1fr)] md:gap-x-8 lg:gap-x-12",
        TOUR_HEIGHT,
      )}
      data-landing-slide="tour"
      aria-roledescription="carousel"
      aria-label={c.tourAria}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={() => (swipe.current = null)}
    >
      {/* Левая колонка: заголовок, вкладки и текст идут подряд, без пустой дыры между ними. */}
      <div className="flex min-h-0 min-w-0 flex-col md:justify-center">
      <div>
        <p className="eyebrow">{c.tourEyebrow}</p>
        <h2 className="mt-2 max-w-xl text-2xl font-bold leading-tight sm:text-3xl lg:text-[2.25rem] lg:leading-tight">
          <span className="text-muted-foreground">{c.tourTitle[0]}</span>
          {c.tourTitle[1]}
        </h2>
      </div>

      {/* Вкладки: ряд прокручивается без полосы и без переноса, чтобы не расти по высоте. */}
      <div
        ref={rowRef}
        role="tablist"
        aria-label={c.tourAria}
        onKeyDown={onKeyDown}
        className="relative -mx-5 mt-3 flex gap-1 overflow-x-auto px-5 [-ms-overflow-style:none] [scrollbar-width:none] [mask-image:linear-gradient(to_right,#000_calc(100%-1.25rem),transparent)] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:mt-4 sm:px-0 "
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
                "flex h-11 shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full px-3.5 text-sm transition-colors duration-200 sm:px-4",
                on
                  ? "bg-foreground font-semibold text-background"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <span
                className={cn(
                  "tabular-nums transition-colors duration-200",
                  on ? "text-background/60" : "text-muted-foreground/50",
                )}
              >
                {pad(i + 1)}
              </span>
              {s.tab}
              {"badge" in s && s.badge ? (
                <span
                  data-nav-mark="chat"
                  className={cn(
                    "shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold leading-4",
                    on
                      ? "border border-background/30 bg-background/15 text-background"
                      : "border border-border bg-background text-muted-foreground",
                  )}
                >
                  {s.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* Текст слайда: на телефоне над мокапом, на компьютере под вкладками слева. */}
      <div className="relative mt-3 min-h-0 touch-pan-y select-none sm:mt-5">
        <div className="grid [&>*]:col-start-1 [&>*]:row-start-1">
          {slides.map((s, i) => {
            const on = i === active;
            return (
              <div
                key={s.tab}
                id={`tour-slide-${i}`}
                role="tabpanel"
                aria-labelledby={`tour-tab-${i}`}
                aria-hidden={!on}
                className={slideMotion(i)}
              >
                <p className="font-display text-sm font-semibold tabular-nums text-muted-foreground">
                  <span className="text-foreground">{pad(i + 1)}</span> / {pad(total)}
                </p>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground sm:text-base lg:text-lg lg:leading-relaxed">
                  <Rich text={s.text} />
                </p>
                <div className="mt-4 hidden gap-2 md:flex">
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
              </div>
            );
          })}
        </div>
      </div>
      </div>

      {/* Телефон: на компьютере на всю высоту блока справа, на телефоне - оставшееся место внизу. */}
      <div
        data-testid="tour-phone"
        className={cn(
          "flex min-h-0 w-full touch-pan-y select-none justify-center [container-type:size]",
          "md:col-start-2 md:row-start-1 md:mt-0 md:h-full md:justify-end",
        )}
      >
        <div className="grid h-full min-h-0 w-full max-w-full items-center justify-items-center md:justify-items-end [&>*]:col-start-1 [&>*]:row-start-1">
          {slides.map((s, i) => {
            const on = i === active;
            const shot = LANDING_SLIDER_SHOTS[i];
            if (!shot) return null;
            return (
              <div
                key={s.tab}
                className={cn("flex h-full min-h-0 w-full items-center justify-center md:justify-end", slideMotion(i))}
                aria-hidden={!on}
              >
                <LandingMedia
                  ratio="1/2"
                  className="aspect-[1/2] h-auto w-[min(100cqw,50cqh)] max-h-full max-w-full rounded-[1.6rem] border-[5px] border-[#1c1c1e] bg-[#1c1c1e] shadow-soft ring-1 ring-white/15 md:rounded-[1.85rem] md:border-[6px]"
                >
                  <img
                    src={landingSliderSrc(landingSliderShotForLang(shot, lang))}
                    alt={c.tourShotAlt(s.tab)}
                    width={480}
                    height={960}
                    loading="eager"
                    fetchPriority={i === 0 ? "high" : "low"}
                    decoding={i === 0 ? "sync" : "async"}
                    draggable={false}
                    className="rounded-[1.15rem] md:rounded-[1.4rem]"
                  />
                </LandingMedia>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
