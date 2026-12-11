import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

/** Порог прокрутки (px): мелкие дрожания пальца панель не сворачивают и не разворачивают. */
export const COLLAPSE_SCROLL_DELTA_PX = 14;
/** После тапа по ручке прокрутку не слушаем: инерция после жеста не должна тут же переключать панель обратно. */
export const COLLAPSE_TAP_LOCK_MS = 700;

/** Ближайший прокручиваемый по вертикали родитель (в кабинете это main), иначе окно. */
export function findScrollParent(el: HTMLElement | null): HTMLElement | Window {
  let p = el?.parentElement ?? null;
  while (p) {
    const oy = window.getComputedStyle(p).overflowY;
    if (oy === "auto" || oy === "scroll") return p;
    p = p.parentElement;
  }
  return window;
}

/**
 * Сворачиваемая нижняя панель на телефоне: верхняя часть прячется, остаётся тонкая полоска.
 * - вниз по ленте - сворачивается; вверх - разворачивается, но только если до этого её свернула прокрутка;
 * - тап по ручке переключает вручную (toggle);
 * - по умолчанию свёрнута (defaultCollapsed): лента остаётся на виду, развернуть можно тапом.
 * enabled=false (компьютер) - ничего не слушаем и не сворачиваем.
 */
export function useCollapsibleBar(ref: RefObject<HTMLElement | null>, enabled: boolean, defaultCollapsed = true) {
  const [collapsed, setCollapsed] = useState(defaultCollapsed);
  const autoCollapsed = useRef(false);
  const lockUntil = useRef(0);

  const toggle = useCallback(() => {
    lockUntil.current = Date.now() + COLLAPSE_TAP_LOCK_MS;
    autoCollapsed.current = false;
    setCollapsed((c) => !c);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const target = findScrollParent(ref.current);
    const top = () => (target instanceof Window ? window.scrollY : target.scrollTop);
    let last = top();
    const onScroll = () => {
      const now = top();
      const d = now - last;
      if (Date.now() < lockUntil.current) {
        last = now;
        return;
      }
      if (Math.abs(d) < COLLAPSE_SCROLL_DELTA_PX) return;
      last = now;
      if (d > 0 && now > 24) {
        setCollapsed((c) => {
          if (!c) autoCollapsed.current = true;
          return true;
        });
      } else if (d < 0 && autoCollapsed.current) {
        autoCollapsed.current = false;
        setCollapsed(false);
      }
    };
    target.addEventListener("scroll", onScroll, { passive: true });
    return () => target.removeEventListener("scroll", onScroll);
  }, [enabled, ref]);

  return { collapsed: enabled ? collapsed : false, toggle };
}
