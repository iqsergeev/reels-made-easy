import type { SocialAccountItem } from "@/lib/social-accounts";

/** Активный аккаунт в контексте «Чата»: id аккаунта соцсети или null - «Без аккаунта». Хранится на клиенте. */
const KEY = "xreels-chat-account";

export type ChatAccount = Pick<SocialAccountItem, "id" | "platform" | "username">;

export function readChatAccountChoice(): string | null | undefined {
  try {
    const v = window.localStorage.getItem(KEY);
    if (v === null) return undefined;
    return v === "" ? null : v;
  } catch {
    return undefined;
  }
}

export function saveChatAccountChoice(id: string | null): void {
  try {
    window.localStorage.setItem(KEY, id ?? "");
  } catch {
    // Без localStorage выбор живёт до перезагрузки.
  }
}

/**
 * Какой аккаунт активен: сохранённый выбор, если он ещё подключён; иначе основной аккаунт
 * (или первый); «Без аккаунта» - только если человек выбрал его сам или аккаунтов нет.
 */
export function resolveChatAccount(
  accounts: ChatAccount[],
  saved: string | null | undefined,
): ChatAccount | null {
  if (saved === null) return null;
  if (saved) {
    const hit = accounts.find((a) => a.id === saved);
    if (hit) return hit;
  }
  return accounts.find((a) => (a as Partial<SocialAccountItem>).primary) ?? accounts[0] ?? null;
}

export function accountHandle(a: ChatAccount): string {
  const u = a.username.trim();
  return u.startsWith("@") ? u : `@${u}`;
}
