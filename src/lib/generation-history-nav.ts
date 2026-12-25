/** Переход в «Историю генераций» из блоков, до которых неудобно тянуть колбэк (баланс в «Оплате»). */
export const OPEN_GENERATION_HISTORY_EVENT = "xreels:open-generation-history";

export function requestGenerationHistory(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(OPEN_GENERATION_HISTORY_EVENT));
}
