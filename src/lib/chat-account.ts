import type { SocialAccountItem } from "@/lib/social-accounts";

/** Активный аккаунт в контексте «Чата» и «Моей памяти»: id аккаунта соцсети или null - «Общий профиль». */
const KEY = "xreels-chat-account";
export const CHAT_ACCOUNT_CHANGE_EVENT = "xreels-chat-account-change";

export type ChatAccountPlatform = SocialAccountItem["platform"] | "facebook";

export type ChatAccount = {
  id: string;
  platform: ChatAccountPlatform;
  username: string;
  primary?: boolean;
  connectedAt?: string;
};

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
  try {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent<{ id: string | null }>(CHAT_ACCOUNT_CHANGE_EVENT, { detail: { id } }));
    }
  } catch {
    // Игнорируем в окружениях без CustomEvent.
  }
}

export function subscribeChatAccountChoice(onChange: (id: string | null) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onCustom = (e: Event) => {
    const detail = (e as CustomEvent<{ id?: string | null }>).detail;
    onChange(detail?.id ?? null);
  };
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY) return;
    onChange(e.newValue ? e.newValue : null);
  };
  window.addEventListener(CHAT_ACCOUNT_CHANGE_EVENT, onCustom);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHAT_ACCOUNT_CHANGE_EVENT, onCustom);
    window.removeEventListener("storage", onStorage);
  };
}

/**
 * Какой аккаунт активен: сохранённый выбор, если он ещё подключён; иначе основной аккаунт
 * (или первый); «Общий профиль» (null) - только если человек выбрал его сам или аккаунтов нет.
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
  return accounts.find((a) => a.primary) ?? accounts[0] ?? null;
}

/** Первый подключённый аккаунт (самый ранний по connectedAt или первый в списке). */
export function firstConnectedAccountId(accounts: ChatAccount[]): string | null {
  if (!accounts.length) return null;
  const sorted = [...accounts].sort((a, b) => {
    const ta = Date.parse(a.connectedAt ?? "") || Number.MAX_SAFE_INTEGER;
    const tb = Date.parse(b.connectedAt ?? "") || Number.MAX_SAFE_INTEGER;
    return ta - tb;
  });
  return sorted[0]?.id ?? accounts[0]?.id ?? null;
}

export function accountHandle(a: ChatAccount): string {
  const u = a.username.trim();
  if (!u) return a.platform === "facebook" ? "Facebook" : "@account";
  if (a.platform === "facebook") return u;
  return u.startsWith("@") ? u : `@${u}`;
}
