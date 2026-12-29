/** Открытие окна «Создать свой аватар» из любого места кабинета. */
export const OPEN_AVATAR_CREATION = "xreels:open-avatar-creation";
export const AVATAR_CREATION_CHANGED = "xreels:avatar-creation-changed";

export function openAvatarCreation(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(OPEN_AVATAR_CREATION));
}

export function notifyAvatarCreationChanged(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(AVATAR_CREATION_CHANGED));
}

/** Предложение после регистрации показываем только новым аккаунтам. */
export function isNewAccount(createdAt: string | null | undefined, now = Date.now()): boolean {
  const t = createdAt ? Date.parse(createdAt) : NaN;
  return Number.isFinite(t) && now - t >= 0 && now - t < 3 * 24 * 60 * 60_000;
}
