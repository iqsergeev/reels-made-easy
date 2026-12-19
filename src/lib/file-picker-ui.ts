/**
 * Системный выбор файла (медиатека): после «назад» без выбора браузер часто не шлёт change,
 * фокус остаётся на скрытом input, а Radix/vaul могут оставить pointer-events: none на body.
 * Эти помощники возвращают экран в рабочее состояние, чтобы повторное открытие и «Выбрать хуки» не зависали.
 */

const OPEN_OVERLAY =
  '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [data-vaul-drawer][data-state="open"]';

export function hasOpenUiOverlay(root: ParentNode = document): boolean {
  return Boolean(root.querySelector(OPEN_OVERLAY));
}

/** Снимает залипшие блокировки, только если на экране нет открытого окна или шторки. */
export function restoreOrphanUiLocks(root: ParentNode = document): void {
  if (typeof document === "undefined") return;
  if (hasOpenUiOverlay(root)) return;
  const { body, documentElement } = document;
  if (body.style.pointerEvents === "none") body.style.pointerEvents = "";
  if (body.style.overflow === "hidden") body.style.overflow = "";
  body.removeAttribute("data-scroll-locked");
  documentElement.removeAttribute("data-scroll-locked");
  if (documentElement.style.pointerEvents === "none") documentElement.style.pointerEvents = "";
}

export function resetFileInput(input: HTMLInputElement | null | undefined): void {
  if (!input) return;
  input.value = "";
  if (typeof document !== "undefined" && document.activeElement === input) input.blur();
}

export function bindFilePickerCancel(input: HTMLInputElement, onCancel: () => void): () => void {
  const handle = () => onCancel();
  input.addEventListener("cancel", handle);
  return () => input.removeEventListener("cancel", handle);
}
