/**
 * Конфликт времени в медиаплане с учётом аккаунтов (1.671).
 * Два ролика на одно и то же время - конфликт, только если у них совпадает или пересекается
 * целевой аккаунт. Ролик без известного целевого аккаунта (общий слот) считается занятым
 * для всех аккаунтов - как было раньше.
 */

export type SlotAccount = {
  /** id аккаунта или «platform:<сеть>», если известна только сеть (основной аккаунт сети). */
  id: string;
  platform: string;
};

/** null - целевые аккаунты неизвестны (общий слот без аккаунта). */
export type SlotAccounts = SlotAccount[] | null;

export const PLATFORM_KEY_PREFIX = "platform:";

export function platformAccount(platform: string): SlotAccount {
  return { id: PLATFORM_KEY_PREFIX + platform, platform };
}

/** Аккаунты ролика по строкам публикаций. Нет строк - аккаунты неизвестны. */
export function accountsFromPublications(
  pubs: readonly { platform: string; accountId?: string | null }[] | null | undefined,
): SlotAccounts {
  if (!pubs?.length) return null;
  const out: SlotAccount[] = [];
  for (const p of pubs) {
    const raw = typeof p.accountId === "string" ? p.accountId.trim() : "";
    const acc = raw ? { id: raw, platform: p.platform } : platformAccount(p.platform);
    if (!out.some((x) => x.id === acc.id && x.platform === acc.platform)) out.push(acc);
  }
  return out.length ? out : null;
}

function sameAccount(x: SlotAccount, y: SlotAccount): boolean {
  if (x.id === y.id) return true;
  // Выбор «вся сеть» (основной аккаунт сети) пересекается с любым аккаунтом этой сети.
  if (x.id === PLATFORM_KEY_PREFIX + y.platform) return true;
  if (y.id === PLATFORM_KEY_PREFIX + x.platform) return true;
  return false;
}

/** Пересекаются ли наборы аккаунтов. Неизвестный или пустой набор пересекается со всеми. */
export function accountsOverlap(a: SlotAccounts | undefined, b: SlotAccounts | undefined): boolean {
  if (!a?.length || !b?.length) return true;
  return a.some((x) => b.some((y) => sameAccount(x, y)));
}

export type BusySlot = { at: string | null | undefined; accounts: SlotAccounts };

/** Есть ли на это время другой ролик, который пересекается по аккаунтам. Сравнение по миллисекундам. */
export function hasAccountTimeConflict(p: {
  at: string;
  accounts: SlotAccounts;
  busy: readonly BusySlot[];
}): boolean {
  const t = Date.parse(p.at);
  if (!Number.isFinite(t)) return false;
  return p.busy.some((b) => {
    const bt = b.at ? Date.parse(b.at) : NaN;
    return Number.isFinite(bt) && bt === t && accountsOverlap(p.accounts, b.accounts);
  });
}

/** Часть ключа для детерминированного id загруженного MP4: одинаковые аккаунты - одинаковый id. */
export function accountsKeyPart(accounts: SlotAccounts): string {
  if (!accounts?.length) return "";
  return "|" + [...new Set(accounts.map((a) => a.id))].sort().join(",");
}
