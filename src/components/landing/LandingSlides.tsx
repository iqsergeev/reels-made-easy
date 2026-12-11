import { useCallback, useEffect, useRef, useState } from "react";

const SLIDE_SELECTOR = "[data-landing-slide]";
const PHONE = "(max-width: 639px)";

function prefersReducedMotion() {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
    : false;
}

/** Пробел и стрелки не перехватываем в полях ввода, на кнопках, ссылках и в открытых окнах. */
function isInteractiveTarget(target: EventTarget | null) {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest(
      'input, textarea, select, button, a[href], summary, [contenteditable=""], [contenteditable="true"], [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [role="slider"], [role="tab"]',
    ),
  );
}

function allSlides(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>(SLIDE_SELECTOR));
}

function navSlides(): HTMLElement[] {
  return allSlides();
}


/**
 * Лендинг как презентация: полоски-индикаторы сбоку (кликабельные, показывают текущий блок),
 * пробел / PageDown / стрелка вниз - следующий блок, Shift+пробел / PageUp / стрелка вверх - предыдущий.
 * Переход плавный, при prefers-reduced-motion - мгновенный.
 */
export function LandingSlides() {
  const [count, setCount] = useState(0);
  const [active, setActive] = useState(0);
  const slidesRef = useRef<HTMLElement[]>([]);
  const activeRef = useRef(0);

  /** Блок, к которому сейчас едем по клавише или полоске; null - программного перехода нет. */
  const targetRef = useRef<number | null>(null);
  const targetTimer = useRef(0);

  const goTo = useCallback((index: number) => {
    const slides = slidesRef.current;
    const i = Math.max(0, Math.min(slides.length - 1, index));
    targetRef.current = i;
    window.clearTimeout(targetTimer.current);
    // Страховка: если прокрутка не доехала (прервана), цель сбрасывается сама.
    targetTimer.current = window.setTimeout(() => {
      targetRef.current = null;
    }, 1600);
    slides[i]?.scrollIntoView({
      behavior: prefersReducedMotion() ? "auto" : "smooth",
      block: "start",
    });
  }, []);

  /** Конец документа - после последнего блока, там подвал. */
  const goToEnd = useCallback(() => {
    const slides = slidesRef.current;
    targetRef.current = slides.length;
    window.clearTimeout(targetTimer.current);
    targetTimer.current = window.setTimeout(() => {
      targetRef.current = null;
    }, 1600);
    window.scrollTo({
      top: document.documentElement.scrollHeight,
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    });
  }, []);

  const refreshList = useCallback(() => {
    slidesRef.current = navSlides();
    setCount(slidesRef.current.length);
  }, []);

  useEffect(() => {
    const mq = window.matchMedia(PHONE);
    const apply = () => refreshList();
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [refreshList]);

  // Текущий блок: тот, чей верх выше середины экрана.
  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const slides = slidesRef.current;
      const line = window.innerHeight * 0.5;
      let cur = 0;
      for (let i = 0; i < slides.length; i++) {
        if (slides[i]!.getBoundingClientRect().top <= line) cur = i;
      }
      // У самого низа страницы (подвал) - последний блок.
      const doc = document.documentElement;
      if (window.scrollY + window.innerHeight >= doc.scrollHeight - 2 && slides.length) {
        cur = slides.length - 1;
      }
      if (cur !== activeRef.current) {
        activeRef.current = cur;
        setActive(cur);
      }
    };
    const onScroll = () => {
      if (!raf) raf = window.requestAnimationFrame(update);
    };
    // Пользователь сам крутит колесом или пальцем - забываем программную цель.
    const onManual = () => {
      targetRef.current = null;
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    window.addEventListener("wheel", onManual, { passive: true });
    window.addEventListener("touchmove", onManual, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      window.removeEventListener("wheel", onManual);
      window.removeEventListener("touchmove", onManual);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [count]);

  // Клавиатура.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (isInteractiveTarget(e.target) || isInteractiveTarget(document.activeElement)) return;
      const slides = slidesRef.current;
      if (!slides.length) return;
      // Быстрые повторные нажатия считаем от блока, к которому уже едем, а не от текущей позиции прокрутки.
      const cur = targetRef.current ?? activeRef.current;
      let next: number | null = null;
      switch (e.key) {
        case " ":
        case "Spacebar":
          next = e.shiftKey ? cur - 1 : cur + 1;
          break;
        case "PageDown":
        case "ArrowDown":
          next = cur + 1;
          break;
        case "PageUp":
        case "ArrowUp":
          next = cur - 1;
          break;
        default:
          return;
      }
      if (next > slides.length - 1) {
        const doc = document.documentElement;
        if (cur >= slides.length || window.scrollY + window.innerHeight >= doc.scrollHeight - 2) return;
        e.preventDefault();
        goToEnd();
        return;
      }
      if (next < 0) return;
      e.preventDefault();
      goTo(next);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goTo]);

  if (count < 2) return null;
  const en = typeof document !== "undefined" && document.documentElement.lang.startsWith("en");

  return (
    <nav
      className="landing-dots"
      aria-label={en ? "Page sections" : "Блоки страницы"}
      data-testid="landing-dots"
    >
      {Array.from({ length: count }).map((_, i) => (
        <button
          key={i}
          type="button"
          className="landing-dot"
          aria-label={en ? `Section ${i + 1} of ${count}` : `Блок ${i + 1} из ${count}`}
          aria-current={i === active ? "true" : undefined}
          onClick={(e) => {
            // Клик мышью не оставляет фокус на полоске, иначе следующий пробел нажмёт её снова.
            if (e.detail > 0) e.currentTarget.blur();
            goTo(i);
          }}
        >
          <i />
        </button>
      ))}
    </nav>
  );
}
