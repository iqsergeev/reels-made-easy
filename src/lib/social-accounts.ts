/**
 * Несколько аккаунтов Instagram и TikTok у одного человека (миграция 0046, public.social_accounts).
 * Правила без сети и базы: лимит подключений, основной аккаунт сети, выбор аккаунтов для публикации.
 */
import type { PublishNetwork } from "./publish-targets";

/** Сети, где можно держать несколько аккаунтов. Facebook - одна страница, как раньше. */
export const MULTI_ACCOUNT_PLATFORMS = ["instagram", "tiktok"] as const;
export type MultiAccountPlatform = (typeof MULTI_ACCOUNT_PLATFORMS)[number];

export function isMultiAccountPlatform(value: unknown): value is MultiAccountPlatform {
  return value === "instagram" || value === "tiktok";
}

/** Без подписки (демо) - как раньше: один аккаунт на сеть. С подпиской - без ограничения. */
export const FREE_ACCOUNTS_PER_PLATFORM = 1;

/** Подключённый аккаунт для кабинета: только то, что можно показать в браузере. */
export type SocialAccountItem = {
  /** id аккаунта в Zernio. */
  id: string;
  platform: MultiAccountPlatform;
  username: string;
  /** Автопилот ставит ролики в этот аккаунт. */
  autopilot: boolean;
  /** Основной аккаунт сети (profiles.*): музыка, пробные Reels, разбор профиля. */
  primary: boolean;
  connectedAt: string;
};

export type SocialAccountRow = {
  platform: string;
  zernio_account_id: string;
  username: string | null;
  autopilot: boolean | null;
  connected_at: string | null;
};

/** null - лимита нет (подписка). */
export function accountLimit(active: boolean): number | null {
  return active ? null : FREE_ACCOUNTS_PER_PLATFORM;
}

/** Можно ли подключить ещё один аккаунт этой сети. Проверка на сервере перед сохранением. */
export function canAddAccount(p: { active: boolean; count: number }): boolean {
  const limit = accountLimit(p.active);
  return limit === null || p.count < limit;
}

/**
 * Строки базы → список для кабинета (старые первыми). Основной - тот, что в profiles;
 * если его нет в списке - самый старый.
 */
export function toAccountItems(
  rows: SocialAccountRow[],
  primary: Partial<Record<MultiAccountPlatform, string | null>>,
): SocialAccountItem[] {
  const items: SocialAccountItem[] = [];
  const seen = new Set<string>();
  const sorted = rows
    .filter((row): row is SocialAccountRow => Boolean(row?.zernio_account_id))
    .sort(
      (a, b) =>
        Date.parse(a.connected_at ?? "") - Date.parse(b.connected_at ?? "") ||
        a.zernio_account_id.localeCompare(b.zernio_account_id),
    );
  for (const row of sorted) {
    if (!isMultiAccountPlatform(row.platform) || seen.has(row.zernio_account_id)) continue;
    seen.add(row.zernio_account_id);
    items.push({
      id: row.zernio_account_id,
      platform: row.platform,
      username: (row.username ?? "").replace(/^@/, ""),
      autopilot: row.autopilot !== false,
      primary: false,
      connectedAt: row.connected_at ?? "",
    });
  }
  for (const platform of MULTI_ACCOUNT_PLATFORMS) {
    const list = items.filter((item) => item.platform === platform);
    if (!list.length) continue;
    const main = list.find((item) => item.id === primary[platform]) ?? list[0]!;
    main.primary = true;
  }
  return items;
}

/**
 * Аккаунты из profiles, которых ещё нет в social_accounts (до миграции 0046 или гонка) -
 * добавляем в список, чтобы старое подключение не пропало.
 */
export function withLegacyAccounts(
  items: SocialAccountItem[],
  legacy: Partial<
    Record<MultiAccountPlatform, { id: string | null; username: string | null } | null>
  >,
): SocialAccountItem[] {
  const out = [...items];
  for (const platform of MULTI_ACCOUNT_PLATFORMS) {
    const acc = legacy[platform];
    const id = acc?.id?.trim() ?? "";
    if (!id || out.some((item) => item.id === id)) continue;
    const hasPrimary = out.some((item) => item.platform === platform && item.primary);
    out.unshift({
      id,
      platform,
      username: (acc?.username ?? "").replace(/^@/, ""),
      autopilot: true,
      primary: !hasPrimary,
      connectedAt: "",
    });
  }
  return out;
}

/** Новый основной аккаунт сети после отключения: самый старый из оставшихся или null. */
export function nextPrimary(
  items: SocialAccountItem[],
  platform: MultiAccountPlatform,
  removedId: string,
): SocialAccountItem | null {
  return items.find((item) => item.platform === platform && item.id !== removedId) ?? null;
}

export type PublishAccount = { platform: PublishNetwork; id: string; primary?: boolean };

/**
 * Куда публиковать по нажатию «Опубликовать»: выбранные аккаунты (только свои), а для
 * выбранных сетей без отмеченного аккаунта - основной аккаунт сети, как раньше.
 */
export function pickPublishAccounts(p: {
  own: PublishAccount[];
  accountIds?: string[] | undefined;
  platforms: PublishNetwork[];
  /** Строгий режим: при переданном accountIds не подставлять дефолтные аккаунты даже для Facebook. */
  strictAccounts?: boolean;
}): PublishAccount[] {
  const out: PublishAccount[] = [];
  if (p.accountIds !== undefined) {
    if (!p.accountIds.length) return [];
    const wanted = new Set(p.accountIds);
    for (const acc of p.own) {
      if (wanted.has(acc.id) && !out.some((other) => other.id === acc.id)) out.push(acc);
    }
    // Facebook не хранится в social_accounts (одна страница в profiles): разрешаем только если явно выбран в platforms.
    if (!p.strictAccounts && p.platforms.includes("facebook") && !out.some((acc) => acc.platform === "facebook")) {
      const fb = p.own.find((acc) => acc.platform === "facebook");
      if (fb) out.push(fb);
    }
    return out;
  }
  // Старые клиенты без accountIds - основной аккаунт выбранной сети.
  for (const platform of p.platforms) {
    if (out.some((acc) => acc.platform === platform)) continue;
    const list = p.own.filter((acc) => acc.platform === platform);
    const main = list.find((acc) => acc.primary) ?? list[0];
    if (main && !out.some((acc) => acc.platform === platform)) out.push(main);
  }
  return out;
}

export type PublishTargetVerification =
  | { ok: true; accounts: PublishAccount[] }
  | {
      ok: false;
      error: "empty_accounts" | "account_mismatch";
      expectedIds: string[];
      actualIds: string[];
    };

/**
 * Серверная сверка получателей перед фактической отправкой:
 * при явно переданном списке accountIds фактический список получателей должен
 * совпадать с выбранным 1-в-1 (без лишних аккаунтов и без подмены на дефолтные).
 */
export function verifyPublishTargets(p: {
  requestedAccountIds?: readonly string[] | undefined;
  resolvedAccounts: readonly PublishAccount[];
  /** Разрешить страницу Facebook, если она выбрана отдельно от social_accounts. */
  allowFacebookFallback?: boolean;
}): PublishTargetVerification {
  const actualAccounts = [...p.resolvedAccounts];
  const actualIds = [...new Set(actualAccounts.map((acc) => acc.id))];
  if (p.requestedAccountIds !== undefined) {
    const expectedIds = [...new Set(p.requestedAccountIds.filter(Boolean))];
    if (!expectedIds.length || !actualIds.length) {
      return { ok: false, error: "empty_accounts", expectedIds, actualIds };
    }
    const expectedSet = new Set(expectedIds);
    const checkedIds = p.allowFacebookFallback
      ? [
          ...new Set(
            actualAccounts
              .filter((acc) => acc.platform !== "facebook" || expectedSet.has(acc.id))
              .map((acc) => acc.id),
          ),
        ]
      : actualIds;
    const checkedSet = new Set(checkedIds);
    if (
      checkedIds.length !== expectedIds.length ||
      !expectedIds.every((id) => checkedSet.has(id))
    ) {
      return { ok: false, error: "account_mismatch", expectedIds, actualIds };
    }
    return { ok: true, accounts: actualAccounts };
  }
  if (!actualIds.length) {
    return { ok: false, error: "empty_accounts", expectedIds: [], actualIds: [] };
  }
  return { ok: true, accounts: actualAccounts };
}

/**
 * Делит аккаунты на посты Zernio: в одном посте не больше одного аккаунта каждой сети,
 * чтобы статистика (пост + сеть) не путала аккаунты. Основные - в первом посте, как раньше.
 */
export function splitIntoPosts<T extends { platform: string; primary?: boolean }>(
  accounts: T[],
): T[][] {
  const ordered = [...accounts].sort(
    (a, b) => Number(Boolean(b.primary)) - Number(Boolean(a.primary)),
  );
  const posts: T[][] = [];
  for (const acc of ordered) {
    const slot = posts.find((post) => !post.some((other) => other.platform === acc.platform));
    if (slot) slot.push(acc);
    else posts.push([acc]);
  }
  return posts;
}

/** Ключ строки публикации: сеть + аккаунт ('' у старых строк без аккаунта). */
export function publicationKey(p: { platform: string; accountId?: string | null }): string {
  return `${p.platform}:${p.accountId ?? ""}`;
}

/**
 * Строка публикации относится к аккаунту: тот же id, а у старых строк без id -
 * к основному аккаунту сети.
 */
export function publicationMatchesAccount(
  pub: { platform: string; accountId?: string | null },
  account: PublishAccount,
): boolean {
  if (pub.platform !== account.platform) return false;
  if (pub.accountId) return pub.accountId === account.id;
  return Boolean(account.primary);
}

/** «3 аккаунта» / «3 accounts». */
export function accountCountLabel(count: number, lang: "ru" | "en"): string {
  if (lang === "en") return `${count} ${count === 1 ? "account" : "accounts"}`;
  const mod10 = count % 10;
  const mod100 = count % 100;
  const word =
    mod10 === 1 && mod100 !== 11
      ? "аккаунт"
      : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
        ? "аккаунта"
        : "аккаунтов";
  return `${count} ${word}`;
}
