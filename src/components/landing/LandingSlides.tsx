import { useCallback, useEffect, useRef, useState } from "react";

const SLIDE_SELECTOR = "[data-landing-slide]";
const MIN_SCALE = 0.45;
const PHONE = "(max-width: 639px)";
/** Кнопка и полоса с кодовым словом - части соседних блоков, а не отдельные слайды на телефоне. */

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

function kindOf(el: HTMLElement) {
  return el.getAttribute("data-landing-slide") ?? "";
}

function isPhone() {
  return typeof window !== "undefined" && window.matchMedia(PHONE).matches;
}

/** Слайды, между которыми листают: на телефоне кнопка и полоса с кодовым словом - части соседних блоков. */
function navSlides(): HTMLElement[] {
  const phone = isPhone();
  return allSlides().filter((el) => !(phone && PHONE_PARTS.has(kindOf(el))));
}
const PHONE_PARTS = new Set(["cta", "marquee"]);


const INNER_SELECTOR = ".landing-slide-inner";

const DISPLAY_CLASSES = ["flex", "grid", "hidden", "contents", "inline-flex", "inline-grid"];

/** Содержимое блока - один внутренний контейнер на всю ширину, его можно сжать и растянуть обратно. */
function ensureInner(slide: HTMLElement): HTMLElement {
  const existing = slide.querySelector<HTMLElement>(`:scope > ${INNER_SELECTOR}`);
  if (existing) return existing;
  const inner = document.createElement("div");
  inner.className = `landing-slide-inner ${slide.className}`;
  for (const c of DISPLAY_CLASSES) inner.classList.remove(c);
  inner.removeAttribute("id");
  inner.removeAttribute("data-landing-slide");
  slide.insertBefore(inner, slide.firstChild);
  return inner;
}

/** Переносит в контейнер прямых детей блока, кроме самого контейнера и привязанных полос (фон, бегущая строка). */
function adoptChildren(slide: HTMLElement, inner: HTMLElement) {
  for (const child of Array.from(slide.childNodes)) {
    if (child === inner) continue;
    if (child instanceof HTMLElement && child.hasAttribute("data-landing-loan")) continue;
    inner.appendChild(child);
  }
}

function clearFit(slide: HTMLElement) {
  const inner = slide.querySelector<HTMLElement>(`:scope > ${INNER_SELECTOR}`);
  if (!inner) return;
  inner.style.zoom = "";
  inner.style.width = "";
}

/**
 * Телефон: если содержимое блока выше доступной высоты экрана, внутренний контейнер сжимается (zoom),
 * а ширина ему задаётся 100/s %, чтобы после сжатия блок снова был во всю ширину экрана.
 * Фон блока не сжимается: один блок = один экран без внутренней прокрутки.
 */
function fitSlide(slide: HTMLElement) {
  const inner = ensureInner(slide);
  adoptChildren(slide, inner);
  clearFit(slide);
  const cs = getComputedStyle(slide);
  const padTop = parseFloat(cs.paddingTop) || 0;
  const padBottom = parseFloat(cs.paddingBottom) || 0;
  let room = slide.clientHeight - padTop - padBottom;
  // Полоса с кодовым словом внизу галереи занимает место - не залезаем под неё.
  const loan = slide.parentElement?.querySelector<HTMLElement>(":scope > [data-landing-loan='marquee']");
  if (loan && kindOf(slide) === "gallery" && isPhone()) room -= loan.getBoundingClientRect().height + 12;
  if (room <= 0) return;
  let s = 1;
  while (s > MIN_SCALE) {
    const used = inner.getBoundingClientRect().height;
    if (used <= room + 1) break;
    s = Math.round((s - 0.03) * 100) / 100;
    inner.style.zoom = String(s);
    inner.style.width = `${(100 / s).toFixed(3)}%`;
  }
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

  const goTo = useCallback((index: number) => {
    const slides = slidesRef.current;
    const i = Math.max(0, Math.min(slides.length - 1, index));
    slides[i]?.scrollIntoView({
      behavior: prefersReducedMotion() ? "auto" : "smooth",
      block: "start",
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
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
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
      const cur = activeRef.current;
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
        if (window.scrollY + window.innerHeight >= doc.scrollHeight - 2) return;
        e.preventDefault();
        window.scrollTo({
          top: doc.scrollHeight,
          behavior: prefersReducedMotion() ? "auto" : "smooth",
        });
        return;
      }
      if (next < 0) return;
      e.preventDefault();
      goTo(next);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goTo]);

  // Телефон: подгонка высоких блоков под экран.
  useEffect(() => {
    let timer = 0;
    const fit = () => {
      const phone = isPhone();
      for (const slide of allSlides()) {
        const kind = kindOf(slide);
        if (!phone || kind === "hero" || kind === "assembly" || kind === "tour" || PHONE_PARTS.has(kind)) {
          clearFit(slide);
          continue;
        }
        fitSlide(slide);
      }
    };
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(fit, 80);
    };
    schedule();
    const late = window.setTimeout(fit, 1600);
    window.addEventListener("resize", schedule);
    window.addEventListener("load", schedule);
    void document.fonts?.ready.then(schedule);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(late);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("load", schedule);
    };
  }, [count]);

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
          onClick={() => goTo(i)}
        >
          <i />
        </button>
      ))}
    </nav>
  );
}
