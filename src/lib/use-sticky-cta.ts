import { useEffect, useState, type RefObject } from "react";

/** Атрибут у липкой панели с главной кнопкой раздела (cabinetStickyBarClass). */
export const STICKY_CTA_ATTR = "data-sticky-cta";

/**
 * Есть ли внутри контейнера липкая кнопка «Собрать…» / «Создать видео». Пока есть,
 * плашку «Оформить подписку» не показываем: две липкие плашки и панель вкладок
 * друг над другом закрывали почти половину экрана телефона.
 */
export function useStickyCtaPresent(ref: RefObject<HTMLElement | null>): boolean {
  const [present, setPresent] = useState(false);
  useEffect(() => {
    const root = ref.current;
    if (!root || typeof MutationObserver === "undefined") return;
    const check = () => setPresent(Boolean(root.querySelector(`[${STICKY_CTA_ATTR}]`)));
    check();
    const observer = new MutationObserver(check);
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [ref]);
  return present;
}
