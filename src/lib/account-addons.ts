/**
 * Доплата за аккаунт автопубликации (миграция 0039).
 *
 * Подписка 1 590 ₽ - это сервис: ролики собираются и встают в календарь, их можно скачать
 * и скопировать подпись. Публикация в соцсеть - отдельная подписка на каждый аккаунт:
 * 600 ₽/мес или $7.32/мес (оффер lava.top «Подключить аккаунт»).
 *
 * Проверка включается строкой app_settings.account_addon (offer_id + enforce). Пока её нет -
 * публикация работает как раньше, никто не теряет её без способа оплатить.
 */
import type { PublishNetwork } from "./publish-targets";

export const ADDON_PRICE_RUB = "600 ₽";
export const ADDON_PRICE_USD = "$7.32";

/** Цена доплаты для языка кабинета: на английском - в долларах (как у подписки). */
export function addonPrice(lang: "ru" | "en"): string {
  return lang === "en" ? ADDON_PRICE_USD : ADDON_PRICE_RUB;
}

export type AddonConfig = {
  /** Оффер lava.top для доплаты. Пусто - доплата ещё не настроена. */
  offerId: string | null;
  /** Название оффера в lava.top: по нему распознаём оплату по прямой ссылке. */
  offerName: string | null;
  enforce: boolean;
};

export const ADDON_CONFIG_OFF: AddonConfig = { offerId: null, offerName: null, enforce: false };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Строка app_settings.value → настройки. Любой мусор - выключено. */
export function parseAddonConfig(raw: unknown): AddonConfig {
  if (!raw || typeof raw !== "object") return ADDON_CONFIG_OFF;
  const v = raw as Record<string, unknown>;
  const offerId =
    typeof v["offer_id"] === "string" && UUID_RE.test(v["offer_id"].trim())
      ? v["offer_id"].trim().toLowerCase()
      : null;
  const offerName =
    typeof v["offer_name"] === "string" && v["offer_name"].trim() ? v["offer_name"].trim() : null;
  return { offerId, offerName, enforce: v["enforce"] === true };
}

/** Проверка доплаты включена: есть оффер и enforce. */
export function addonEnforced(config: AddonConfig): boolean {
  return Boolean(config.offerId) && config.enforce;
}

export type AddonRow = {
  platform: string | null;
  zernio_account_id: string | null;
  source: string;
  status: string;
  expires_at: string | null;
};

export type AccountAccess =
  | { covered: true; reason: "free" | "owner" }
  | { covered: true; reason: "paid" | "grandfathered"; until: string; cancelled: boolean }
  | { covered: false; reason: "unpaid" };

/** Строка доплаты действует: оплачена (или отменена, но период не кончился) и срок в будущем. */
export function addonRowActive(row: AddonRow, now = Date.now()): boolean {
  if (row.status !== "active" && row.status !== "cancelled") return false;
  const until = row.expires_at ? Date.parse(row.expires_at) : NaN;
  return Number.isFinite(until) && until > now;
}

/** Можно ли публиковать в этот аккаунт Zernio. */
export function accountAccess(p: {
  config: AddonConfig;
  isOwner: boolean;
  rows: AddonRow[];
  accountId: string | null | undefined;
  now?: number;
}): AccountAccess {
  if (!addonEnforced(p.config)) return { covered: true, reason: "free" };
  if (p.isOwner) return { covered: true, reason: "owner" };
  const now = p.now ?? Date.now();
  const live = p.accountId
    ? p.rows
        .filter((row) => row.zernio_account_id === p.accountId && addonRowActive(row, now))
        .sort((a, b) => Date.parse(b.expires_at ?? "") - Date.parse(a.expires_at ?? ""))
    : [];
  const paid = live.find((row) => row.source === "lava") ?? live[0];
  if (!paid) return { covered: false, reason: "unpaid" };
  return {
    covered: true,
    reason: paid.source === "grandfathered" ? "grandfathered" : "paid",
    until: paid.expires_at ?? "",
    cancelled: paid.status === "cancelled",
  };
}

/** Оплаченная доплата без аккаунта (оплатили по прямой ссылке) - её можно привязать к аккаунту. */
export function unassignedAddon<T extends AddonRow>(rows: T[], now = Date.now()): T | null {
  return (
    rows.find(
      (row) => row.source === "lava" && !row.zernio_account_id && addonRowActive(row, now),
    ) ?? null
  );
}

export type PublishAccess = {
  enforced: boolean;
  accounts: Partial<Record<PublishNetwork, AccountAccess>>;
  /** Доступ по каждому аккаунту Zernio (несколько аккаунтов одной сети, 0046). */
  byAccount?: Record<string, AccountAccess>;
};

/** Доступ по каждой подключённой сети. */
export function publishAccess(p: {
  config: AddonConfig;
  isOwner: boolean;
  rows: AddonRow[];
  ids: Partial<Record<PublishNetwork, string | null>>;
  /** Остальные аккаунты (не основные): доступ по ним - в byAccount. */
  extraIds?: string[];
  now?: number;
}): PublishAccess {
  const accounts: Partial<Record<PublishNetwork, AccountAccess>> = {};
  const byAccount: Record<string, AccountAccess> = {};
  for (const network of Object.keys(p.ids) as PublishNetwork[]) {
    const accountId = p.ids[network];
    if (!accountId) continue;
    accounts[network] = accountAccess({
      config: p.config,
      isOwner: p.isOwner,
      rows: p.rows,
      accountId,
      ...(p.now ? { now: p.now } : {}),
    });
    byAccount[accountId] = accounts[network]!;
  }
  for (const accountId of p.extraIds ?? []) {
    if (!accountId || byAccount[accountId]) continue;
    byAccount[accountId] = accountAccess({
      config: p.config,
      isOwner: p.isOwner,
      rows: p.rows,
      accountId,
      ...(p.now ? { now: p.now } : {}),
    });
  }
  return { enforced: addonEnforced(p.config), accounts, byAccount };
}

/** Можно ли публиковать в этот аккаунт: доплата не включена, оплачена или нет данных (не режем). */
export function accountCovered(access: Pick<PublishAccess, "enforced" | "byAccount"> | null | undefined, accountId: string): boolean {
  if (!access?.enforced) return true;
  return access.byAccount?.[accountId]?.covered !== false;
}

/** Убирает сети без доплаты: в них не публикуем ни сейчас, ни по расписанию. */
export function coveredAccountIds(
  ids: Partial<Record<PublishNetwork, string | null>>,
  access: PublishAccess,
): Partial<Record<PublishNetwork, string | null>> {
  const out: Partial<Record<PublishNetwork, string | null>> = {};
  for (const network of Object.keys(ids) as PublishNetwork[]) {
    const id = ids[network] ?? null;
    out[network] = id && access.accounts[network]?.covered !== false ? id : null;
  }
  return out;
}

export const ADDON_REQUIRED_ERROR =
  "Публикация в этот аккаунт - по доплате 600 ₽/мес. Оплати её в «Профиле» → «Соцсети».";

/** Подключённые сети, в которые без доплаты публиковать нельзя. */
export function lockedNetworks(
  connected: Partial<Record<PublishNetwork, unknown>>,
  access: Pick<PublishAccess, "enforced" | "accounts"> | null | undefined,
): PublishNetwork[] {
  if (!access?.enforced) return [];
  return (Object.keys(connected) as PublishNetwork[]).filter(
    (network) => Boolean(connected[network]) && access.accounts[network]?.covered === false,
  );
}

/** Убирает из подключённых сети без доплаты (для кнопки «Опубликовать»). */
export function withoutLocked<T>(
  connected: Partial<Record<PublishNetwork, T | null>>,
  locked: PublishNetwork[],
): Partial<Record<PublishNetwork, T | null>> {
  const out: Partial<Record<PublishNetwork, T | null>> = { ...connected };
  for (const network of locked) out[network] = null;
  return out;
}
