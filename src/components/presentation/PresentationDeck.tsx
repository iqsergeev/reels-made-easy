import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { ChevronDown } from "lucide-react";
import {
  formatThousands,
  PRESENTATION_SLIDES,
  SLIDE_SECTION,
  type SlideCopy,
} from "@/lib/presentation-content";
import { SLIDE_VISUALS } from "./visuals";
import { PresentationConsult } from "./PresentationConsult";
import "./presentation.css";

const GOAL_CLIENTS = 100000;
const accentStyle = (accent: string): CSSProperties => ({ ["--xp-accent" as string]: accent });

function prefersReducedMotion() {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
    : false;
}

/** Счётчик цели: набегает до 100 000, когда слайд появляется. Без анимации сразу итоговое число. */
function GoalCounter({ running }: { running: boolean }) {
  const [value, setValue] = useState(GOAL_CLIENTS);
  useEffect(() => {
    if (prefersReducedMotion()) {
      setValue(GOAL_CLIENTS);
      return;
    }
    if (!running) {
      setValue(0);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / 1800);
      const eased = 1 - Math.pow(1 - p, 3);
      setValue(GOAL_CLIENTS * eased);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [running]);
  return (
    <span style={{ fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
      {formatThousands(value)}
    </span>
  );
}

function Slide({
  slide,
  index,
  isIn,
  setRef,
}: {
  slide: SlideCopy;
  index: number;
  isIn: boolean;
  setRef: (el: HTMLElement | null) => void;
}) {
  const Visual = SLIDE_VISUALS[slide.id];
  const hero = slide.id === "title";
  const goal = slide.id === "goal";
  return (
    <section
      ref={setRef}
      id={`slide-${index + 1}`}
      data-slide={slide.id}
      aria-label={`${index + 1}. ${slide.label}`}
      className={`xp-slide xp-slide--${slide.kind}${isIn ? " is-in" : ""}`}
      data-kind={slide.kind}
      style={accentStyle(slide.accent)}
    >
      <div className={`xp-inner${slide.id === "consult" ? " xp-inner--consult" : ""}`}>
        <div className="xp-copy">
          {SLIDE_SECTION[slide.kind] ? (
            <div className="xp-kicker xp-r" style={{ ["--i" as string]: 0 }}>
              {SLIDE_SECTION[slide.kind]!.kicker}
            </div>
          ) : null}
          <div
            className={`xp-label${slide.kind === "product" || SLIDE_SECTION[slide.kind] ? " xp-badge" : ""}${slide.kind !== "product" && SLIDE_SECTION[slide.kind] ? " xp-badge--addon" : ""} xp-r`}
            style={{ ["--i" as string]: SLIDE_SECTION[slide.kind] ? 1 : 0 }}
          >
            {hero ? "Презентация платформы" : (SLIDE_SECTION[slide.kind]?.badge ?? slide.label)}
          </div>
          {goal ? (
            <h2
              className="xp-title xp-title--hero xp-title--goal xp-r"
              style={{ ["--i" as string]: 1 }}
              aria-label={slide.title}
            >
              <GoalCounter running={isIn} />
              <span
                style={{
                  display: "block",
                  fontSize: "0.34em",
                  letterSpacing: "-0.02em",
                  marginTop: "0.25em",
                }}
              >
                платящих клиентов
              </span>
            </h2>
          ) : hero ? (
            <h1 className="xp-title xp-title--hero xp-r" style={{ ["--i" as string]: 1 }}>
              xReels<span style={{ color: "var(--xp-accent)" }}>.</span>
            </h1>
          ) : (
            <h2 className="xp-title xp-r" style={{ ["--i" as string]: 1 }}>
              {slide.title}
              {slide.soon ? (
                <span className="xp-soon" data-testid="slide-soon">
                  скоро
                </span>
              ) : null}
            </h2>
          )}
          <p className="xp-lead xp-r" style={{ ["--i" as string]: 2 }}>
            {slide.lead}
          </p>
          {slide.id === "consult" ? (
            <PresentationConsult active={isIn} />
          ) : (
            <ul className="xp-points">
              {slide.points.map((point, i) => (
                <li key={point} className="xp-point xp-r" style={{ ["--i" as string]: 3 + i }}>
                  {point}
                </li>
              ))}
            </ul>
          )}
        </div>
        {slide.id === "consult" ? null : (
          <div className="xp-visual xp-v" style={{ ["--i" as string]: 2 }}>
            <Visual />
          </div>
        )}
      </div>
    </section>
  );
}

/**
 * Слайды на весь экран: прокрутка со «щелчком», точки навигации справа,
 * стрелки, пробел, PageUp/PageDown, Home/End с клавиатуры. Номер слайда пишется в адрес (#5).
 */
export function PresentationDeck() {
  const deckRef = useRef<HTMLDivElement | null>(null);
  const slideEls = useRef<Array<HTMLElement | null>>([]);
  const [ready, setReady] = useState(false);
  const [active, setActive] = useState(0);
  const [shown, setShown] = useState<ReadonlySet<number>>(() => new Set([0]));
  const total = PRESENTATION_SLIDES.length;

  const goTo = useCallback(
    (next: number, instant = false) => {
      const i = Math.max(0, Math.min(total - 1, next));
      slideEls.current[i]?.scrollIntoView({
        behavior: instant || prefersReducedMotion() ? "auto" : "smooth",
        block: "start",
      });
    },
    [total],
  );

  // Наблюдатели: какой слайд по центру (точки) и какие уже на экране (появление текста).
  useEffect(() => {
    const root = deckRef.current;
    if (!root || typeof IntersectionObserver === "undefined") return;
    setReady(true);
    const indexOf = (el: Element) => Number(el.getAttribute("data-index"));
    const center = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(indexOf(e.target));
      },
      { root, rootMargin: "-45% 0px -45% 0px", threshold: 0 },
    );
    const reveal = new IntersectionObserver(
      (entries) => {
        setShown((prev) => {
          const next = new Set(prev);
          for (const e of entries) {
            const i = indexOf(e.target);
            if (e.isIntersecting) next.add(i);
            else next.delete(i);
          }
          return next;
        });
      },
      { root, rootMargin: "0px 0px -15% 0px", threshold: 0 },
    );
    slideEls.current.forEach((el, i) => {
      if (!el) return;
      el.setAttribute("data-index", String(i));
      center.observe(el);
      reveal.observe(el);
    });
    return () => {
      center.disconnect();
      reveal.disconnect();
    };
  }, []);

  // Прямая ссылка на слайд: /presentation#5
  useEffect(() => {
    const m = /^#(\d+)$/.exec(window.location.hash);
    if (m) goTo(Number(m[1]) - 1, true);
  }, [goTo]);
  // Адрес меняем только когда прокрутка успокоилась: replaceState посреди плавной прокрутки её обрывает.
  useEffect(() => {
    if (!ready) return;
    const timer = window.setTimeout(() => {
      const hash = active === 0 ? "" : `#${active + 1}`;
      if (window.location.hash !== hash) {
        window.history.replaceState(
          window.history.state,
          "",
          window.location.pathname + window.location.search + hash,
        );
      }
    }, 500);
    return () => window.clearTimeout(timer);
  }, [active, ready]);

  // Клавиатура для показа: стрелки, пробел, PageUp/PageDown, Home/End.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target;
      if (
        (e.key === " " || e.key === "Enter") &&
        target instanceof Element &&
        target.closest("button, a, input, textarea, select, [contenteditable]")
      )
        return;
      let next: number | null = null;
      switch (e.key) {
        case "ArrowDown":
        case "ArrowRight":
        case "PageDown":
          next = active + 1;
          break;
        case " ":
          next = e.shiftKey ? active - 1 : active + 1;
          break;
        case "ArrowUp":
        case "ArrowLeft":
        case "PageUp":
          next = active - 1;
          break;
        case "Home":
          next = 0;
          break;
        case "End":
          next = total - 1;
          break;
      }
      if (next === null) return;
      e.preventDefault();
      goTo(next);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, goTo, total]);

  const current = PRESENTATION_SLIDES[active] ?? PRESENTATION_SLIDES[0]!;
  const pad = (n: number) => String(n).padStart(2, "0");

  return (
    <div className="xp-root">
      <div
        ref={deckRef}
        className={`xp-deck${ready ? " xp-js" : ""}`}
        data-testid="presentation-deck"
        tabIndex={-1}
      >
        {PRESENTATION_SLIDES.map((slide, i) => (
          <Slide
            key={slide.id}
            slide={slide}
            index={i}
            isIn={shown.has(i)}
            setRef={(el) => {
              slideEls.current[i] = el;
            }}
          />
        ))}
      </div>
      <div className="xp-progress" aria-hidden="true" style={accentStyle(current.accent)}>
        <span style={{ transform: `scaleX(${(active + 1) / total})` }} />
      </div>
      <div className="xp-top" aria-hidden="true">
        <span className="xp-brand">
          xReels<span style={{ color: current.accent }}>.</span>
        </span>
        <span className="xp-count" data-testid="presentation-count">
          {pad(active + 1)} / {pad(total)}
        </span>
      </div>

      <nav className="xp-dots" aria-label="Слайды" style={accentStyle(current.accent)}>
        {PRESENTATION_SLIDES.map((slide, i) => {
          const prev = i > 0 ? PRESENTATION_SLIDES[i - 1] : null;
          const gap = Boolean(prev && prev.kind !== slide.kind);
          const section = SLIDE_SECTION[slide.kind];
          const name = section ? `${section.kicker}: ${slide.label}` : slide.label;
          return (
            <button
              key={slide.id}
              type="button"
              className={`xp-dot xp-dot--${slide.kind}${gap ? " xp-dot--gap" : ""}`}
              data-kind={slide.kind}
              aria-label={`Слайд ${i + 1}: ${name}`}
              aria-current={i === active ? "true" : undefined}
              title={name}
              onClick={() => goTo(i)}
            >
              <i />
            </button>
          );
        })}
      </nav>
      <div className="xp-hint" aria-hidden="true">
        <kbd>←</kbd>
        <kbd>→</kbd>
        <kbd>пробел</kbd>
        <span>листать</span>
      </div>
      <button
        type="button"
        className="xp-next"
        aria-label="Следующий слайд"
        data-hidden={active >= total - 1 ? "true" : "false"}
        onClick={() => goTo(active + 1)}
        tabIndex={active >= total - 1 ? -1 : 0}
      >
        <ChevronDown className="size-5" aria-hidden="true" />
      </button>
    </div>
  );
}
