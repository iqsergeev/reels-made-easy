import { useEffect, useRef, type RefObject } from "react";

/** Ближайший вертикально прокручиваемый предок (лента чата или «Распаковки»). */
export function scrollParentOf(el: HTMLElement | null): HTMLElement | null {
  let cur = el?.parentElement ?? null;
  while (cur && cur !== document.body) {
    const oy = getComputedStyle(cur).overflowY;
    if (oy === "auto" || oy === "scroll") return cur;
    cur = cur.parentElement;
  }
  return null;
}

/** Порог «человек у низа ленты», px: только тогда новые сообщения сами прокручивают ленту. */
export const NEAR_BOTTOM_PX = 80;

/**
 * Следит, у низа ли лента (до появления нового содержимого), и даёт scrollToEnd, который
 * прокручивает только саму ленту и только если человек был у низа. Раньше scrollIntoView на каждом
 * изменении двигал и страницу, и ленту, даже когда человек листал вверх, - экран дёргался (1.388).
 */
export function useStickToBottom(endRef: RefObject<HTMLElement | null>) {
  const nearRef = useRef(true);
  useEffect(() => {
    const box = scrollParentOf(endRef.current);
    if (!box) return;
    const onScroll = () => {
      nearRef.current = box.scrollHeight - box.scrollTop - box.clientHeight <= NEAR_BOTTOM_PX;
    };
    box.addEventListener("scroll", onScroll, { passive: true });
    return () => box.removeEventListener("scroll", onScroll);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [endRef.current]);
  const scrollToEnd = () => {
    if (!nearRef.current) return;
    const box = scrollParentOf(endRef.current);
    if (!box) return;
    if (typeof box.scrollTo === "function")
      box.scrollTo({ top: box.scrollHeight, behavior: "smooth" });
    else box.scrollTop = box.scrollHeight;
  };
  return scrollToEnd;
}
