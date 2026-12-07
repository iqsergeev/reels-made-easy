/**
 * Не больше одной «инициативы» OKI за сессию (1.238): либо мягкий рассказ про платное (oki-sales),
 * либо вопрос про обратную связь (oki-feedback). Кто первый занял - тот и показывается, второй молчит
 * до следующей сессии. Память - sessionStorage вкладки (закрыл вкладку - новая сессия).
 */
export type InitiativeKind = "sales" | "feedback";

const KEY = "reels.okiInitiative";
let memoryClaim: { userId: string; kind: InitiativeKind } | null = null;

/** Занять инициативу. true - можно показывать (никто другой её уже не занял; свой же вид можно повторно). */
export function claimInitiative(userId: string, kind: InitiativeKind): boolean {
  let cur: { userId?: unknown; kind?: unknown } | null = memoryClaim;
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (raw) cur = JSON.parse(raw) as { userId?: unknown; kind?: unknown };
  } catch {
    // Нет sessionStorage - держим в памяти страницы.
  }
  if (cur && cur.userId === userId && cur.kind !== kind) return false;
  memoryClaim = { userId, kind };
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify({ userId, kind, at: Date.now() }));
  } catch {
    // Не сохранили - живёт в памяти.
  }
  return true;
}

/** Только для тестов. */
export function resetInitiative(): void {
  memoryClaim = null;
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}
