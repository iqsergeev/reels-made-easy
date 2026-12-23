/** Событие «подложки добавлены»: кабинет обновляет счётчик автопилота и жёлтую плашку. */
export const BACKINGS_CHANGED_EVENT = "xreels:backings-changed";

export function notifyBackingsChanged(count: number): void {
  if (typeof window === "undefined" || count <= 0) return;
  window.dispatchEvent(new CustomEvent(BACKINGS_CHANGED_EVENT, { detail: { count } }));
}

export function onBackingsChanged(handler: (count: number) => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  const listener = (e: Event) => {
    const n = (e as CustomEvent<{ count?: number }>).detail?.count;
    handler(typeof n === "number" && n > 0 ? n : 1);
  };
  window.addEventListener(BACKINGS_CHANGED_EVENT, listener);
  return () => window.removeEventListener(BACKINGS_CHANGED_EVENT, listener);
}
