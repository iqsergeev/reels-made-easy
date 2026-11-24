import type { AccountAccess } from "./account-addons";
import type { MultiAccountPlatform, SocialAccountItem } from "./social-accounts";
/** Список соцсетей в «Профиле». Новый ряд - новая запись здесь (и данные аккаунта, если сеть уже умеем подключать). */
export const SOCIAL_NETWORKS = [
  {
    id: "instagram",
    /** В кабинете есть OAuth: «Подключить» / «Отключить». */
    connectable: true,
    /** Публикация роликов через Zernio. */
    autopost: true,
  },
  {
    id: "tiktok",
    /** OAuth Zernio (обычный поток): «Подключить» / «Подключить ещё» / «Отключить». */
    connectable: true,
    autopost: true,
  },
  {
    id: "facebook",
    /** Страница Facebook через OAuth (выбор страницы - на нашем экране). */
    connectable: true,
    autopost: true,
  },
] as const;

export type SocialNetworkId = (typeof SOCIAL_NETWORKS)[number]["id"];

export function isSocialNetworkId(value: string): value is SocialNetworkId {
  return SOCIAL_NETWORKS.some((network) => network.id === value);
}

export function socialNetworksWithAutopost(): SocialNetworkId[] {
  return SOCIAL_NETWORKS.filter((network) => network.autopost).map((network) => network.id);
}

export type SocialAccountState = {
  /** @username (Instagram, TikTok) или название страницы (Facebook). */
  username: string;
  busy?: boolean;
  error?: "connect" | "disconnect" | null;
  /** Точный текст ошибки (уже подключён, лимит, отмена…). Без него - общий текст по error. */
  errorText?: string | null;
  onConnect?: () => void;
  onDisconnect?: () => void;
  /** false - «Подключить» скрыта (нет подписки). «Отключить» остаётся, если аккаунт уже есть. */
  connectEnabled?: boolean;
  /** Instagram: проба каталога музыки. null - неизвестно (ничего не показываем). */
  musicAccess?: "available" | "needs_facebook" | null;
  /** Instagram: переподключить через вход Facebook (музыка из каталога). */
  onReconnectFacebook?: () => void;
  /** Доплата за аккаунт автопубликации (600 ₽/мес): статус и оплата. Без неё строки нет. */
  addon?: SocialAddonState;
};

export type SocialAddonState = {
  access: AccountAccess;
  onPay?: () => void;
  busy?: boolean;
  /** Ошибка или итог оплаты под строкой. */
  notice?: { kind: "ok" | "error"; text: string } | null;
};

/** «Переподключить через Facebook» - только когда каталог музыки прямо ответил, что нужен вход через Facebook. */
export function canReconnectViaFacebook(account: SocialAccountState | undefined): boolean {
  if (!account?.onReconnectFacebook || !account.username.trim()) return false;
  return account.musicAccess === "needs_facebook";
}

/** Название страницы Facebook показываем как есть, остальные - как @username. */
export function accountLabel(id: SocialNetworkId, username: string): string {
  return id === "facebook" ? username : `@${username}`;
}

export type SocialAccounts = Partial<Record<SocialNetworkId, SocialAccountState>>;

/** Несколько аккаунтов Instagram и TikTok (0046) в «Соцсетях». */
export type MultiAccountsUi = {
  accounts: SocialAccountItem[];
  /** Подписка есть и миграция на месте: «Подключить ещё» без ограничения. */
  canAddMore: boolean;
  onConnectMore: (platform: MultiAccountPlatform) => void;
  onDisconnectAccount: (platform: MultiAccountPlatform, accountId: string) => void;
  onToggleAutopilot: (accountId: string, on: boolean) => void;
  /** Доплата за конкретный аккаунт. */
  addonFor?: (platform: MultiAccountPlatform, accountId: string) => SocialAddonState | undefined;
  /** Подписки нет: строка «Несколько аккаунтов - по подписке» с переходом к тарифу. */
  onUpgrade?: () => void;
  /** Аккаунт, у которого сейчас идёт переключение автопилота или отключение. */
  busyAccountId?: string | null;
};
