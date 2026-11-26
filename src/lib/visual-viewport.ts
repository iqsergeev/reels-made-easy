import { useEffect } from "react";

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
 * iOS Safari не уменьшает 100dvh под клавиатуру, а сдвигает страницу - нижняя панель «уезжает» в середину.
 * Пишем в :root --vvh/--vvt/--kbh из visualViewport: кабинет занимает ровно видимую часть,
 * поле ввода стоит прямо над клавиатурой и возвращается вниз (с safe-area), когда она закрыта.
 */
export function useVisualViewportVars(): void {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement;
    let raf = 0;
    const apply = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const v = viewportVars(window.innerHeight, vv);
        if (v.open) {
          root.style.setProperty("--vvh", `${v.vvh}px`);
          root.style.setProperty("--vvt", `${v.vvt}px`);
          root.style.setProperty("--kbh", `${v.kbh}px`);
        } else {
          root.style.removeProperty("--vvh");
          root.style.removeProperty("--vvt");
          root.style.removeProperty("--kbh");
          if (window.scrollY !== 0) window.scrollTo(0, 0);
        }
        root.toggleAttribute("data-keyboard", v.open);
      });
    };
    const late = () => window.setTimeout(apply, 120);
    apply();
    vv.addEventListener("resize", apply);
    vv.addEventListener("scroll", apply);
    window.addEventListener("focusout", late);
    window.addEventListener("orientationchange", late);
    return () => {
      cancelAnimationFrame(raf);
      vv.removeEventListener("resize", apply);
      vv.removeEventListener("scroll", apply);
      window.removeEventListener("focusout", late);
      window.removeEventListener("orientationchange", late);
    };
  }, []);
}
