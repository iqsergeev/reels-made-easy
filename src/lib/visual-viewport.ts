import { useEffect } from "react";
import { isCabinetPath } from "@/lib/boot-loader";

/** Клавиатура считается открытой, если съела больше стольких пикселей. */
export const KEYBOARD_MIN_PX = 80;

export type ViewportVars = { vvh: number; vvt: number; kbh: number; open: boolean };

/** Видимая область над клавиатурой: высота, сдвиг сверху и высота клавиатуры. */
export function viewportVars(innerHeight: number, vv: { height: number; offsetTop: number }): ViewportVars {
  const vvh = Math.round(vv.height);
  const vvt = Math.max(0, Math.round(vv.offsetTop));
  const kbh = Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop));
  const open = kbh > KEYBOARD_MIN_PX;
  // Клавиатура закрыта - возвращаемся к обычной раскладке, без зазоров и застрявших сдвигов.
  return open ? { vvh, vvt, kbh, open } : { vvh: Math.round(innerHeight), vvt: 0, kbh: 0, open };
}

/**
 * Сброс window.scrollY в 0 нужен только кабинету: он на высоту экрана,
 * и после закрытия клавиатуры iOS страница не должна остаться сдвинутой.
 * На лендинге (и логине) тот же сброс ломает прокрутку на iPhone: Safari
 * и встроенный браузер шлют visualViewport.scroll на каждый жест, и страница
 * сразу возвращается наверх.
 */
export function shouldResetWindowScroll(pathname: string, keyboardOpen: boolean): boolean {
  return !keyboardOpen && isCabinetPath(pathname);
}

const SCROLLABLE = /(auto|scroll|overlay)/;

/** Ближайший предок, который реально прокручивается по вертикали (с запасом по высоте содержимого). */
function scrollableAncestor(el: Element | null): HTMLElement | null {
  for (let n: Element | null = el; n && n !== document.documentElement; n = n.parentElement) {
    if (!(n instanceof HTMLElement)) continue;
    if (SCROLLABLE.test(getComputedStyle(n).overflowY) && n.scrollHeight > n.clientHeight + 1) return n;
  }
  return null;
}

/**
 * Пока открыта клавиатура iOS, любой вертикальный жест не по ленте двигает видимую область
 * внутри страницы: шапка уезжает за край, а поле ввода - под клавиатуру. Такой жест гасим.
 * dy - смещение пальца: вниз положительное. Лента (и любой прокручиваемый блок) работает как обычно,
 * но на её краю жест тоже гасим, чтобы он не «протекал» в страницу.
 */
export function shouldBlockTouchMove(
  target: EventTarget | null,
  dx: number,
  dy: number,
): boolean {
  if (Math.abs(dy) < Math.abs(dx) || dy === 0) return false;
  const el = target instanceof Element ? target : null;
  if (el?.closest("input, textarea, select, [contenteditable='true']")) return false;
  const box = scrollableAncestor(el);
  if (!box) return true;
  const atTop = box.scrollTop <= 0;
  const atBottom = box.scrollTop + box.clientHeight >= box.scrollHeight - 1;
  return (dy > 0 && atTop) || (dy < 0 && atBottom);
}

/**
 * iOS Safari не уменьшает 100dvh под клавиатуру, а сдвигает страницу - нижняя панель «уезжает» в середину.
 * Пишем в :root --vvh/--vvt/--kbh из visualViewport: кабинет занимает ровно видимую часть,
 * поле ввода стоит прямо над клавиатурой и возвращается вниз (с safe-area), когда она закрыта.
 */
export function useVisualViewportVars(pathname: string): void {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement;
    let raf = 0;
    const apply = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const onCabinet = isCabinetPath(window.location.pathname);
        if (!onCabinet) {
          // Ушли с кабинета: не держим его переменные и не трогаем прокрутку лендинга.
          root.style.removeProperty("--vvh");
          root.style.removeProperty("--vvt");
          root.style.removeProperty("--kbh");
          root.removeAttribute("data-keyboard");
          root.removeAttribute("data-cabinet");
          return;
        }
        // Кабинет - это окно во весь экран: сама страница не прокручивается (см. styles.css).
        root.setAttribute("data-cabinet", "");
        const v = viewportVars(window.innerHeight, vv);
        if (v.open) {
          root.style.setProperty("--vvh", `${v.vvh}px`);
          root.style.setProperty("--vvt", `${v.vvt}px`);
          root.style.setProperty("--kbh", `${v.kbh}px`);
        } else {
          root.style.removeProperty("--vvh");
          root.style.removeProperty("--vvt");
          root.style.removeProperty("--kbh");
          if (shouldResetWindowScroll(window.location.pathname, v.open) && window.scrollY !== 0) {
            window.scrollTo(0, 0);
          }
        }
        root.toggleAttribute("data-keyboard", v.open);
      });
    };
    const late = () => window.setTimeout(apply, 120);
    // Страница в кабинете всегда на нуле: сдвигается только видимая область, её догоняет --vvt.
    const pin = () => {
      if (isCabinetPath(window.location.pathname) && window.scrollY !== 0) window.scrollTo(0, 0);
    };
    const onFocusIn = (e: FocusEvent) => {
      const t = e.target;
      if (t instanceof Element && t.closest("input, textarea, [contenteditable='true']")) {
        pin();
        apply();
        // iOS открывает клавиатуру с задержкой: ещё раз, когда она выехала.
        window.setTimeout(() => {
          pin();
          apply();
        }, 300);
      }
    };
    let startX = 0;
    let startY = 0;
    const onTouchStart = (e: TouchEvent) => {
      startX = e.touches[0]?.clientX ?? 0;
      startY = e.touches[0]?.clientY ?? 0;
    };
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 1 || !e.cancelable) return;
      if (!root.hasAttribute("data-keyboard") || !isCabinetPath(window.location.pathname)) return;
      const t = e.touches[0];
      if (!t) return;
      if (shouldBlockTouchMove(e.target, t.clientX - startX, t.clientY - startY)) e.preventDefault();
    };
    apply();
    vv.addEventListener("resize", apply);
    vv.addEventListener("scroll", apply);
    window.addEventListener("focusout", late);
    window.addEventListener("orientationchange", late);
    window.addEventListener("scroll", pin, { passive: true });
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("touchstart", onTouchStart, { passive: true });
    document.addEventListener("touchmove", onTouchMove, { passive: false });
    return () => {
      cancelAnimationFrame(raf);
      vv.removeEventListener("resize", apply);
      vv.removeEventListener("scroll", apply);
      window.removeEventListener("focusout", late);
      window.removeEventListener("orientationchange", late);
      window.removeEventListener("scroll", pin);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("touchstart", onTouchStart);
      document.removeEventListener("touchmove", onTouchMove);
    };
    // pathname в зависимостях: после ухода из кабинета снимаем data-cabinet, и лендинг снова прокручивается.
  }, [pathname]);
}
