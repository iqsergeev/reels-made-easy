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
    /** Подключение из кабинета пока не делаем: аккаунт только показываем, если он уже есть. */
    connectable: false,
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
  username: string;
  busy?: boolean;
  error?: "connect" | "disconnect" | null;
  onConnect?: () => void;
  onDisconnect?: () => void;
  /** false - «Подключить» скрыта (нет подписки). «Отключить» остаётся, если аккаунт уже есть. */
  connectEnabled?: boolean;
  /** Instagram: проба каталога музыки. null - неизвестно (ничего не показываем). */
  musicAccess?: "available" | "needs_facebook" | null;
  /** Instagram: переподключить через вход Facebook (музыка из каталога). */
  onReconnectFacebook?: () => void;
};

/** «Переподключить через Facebook» - только когда каталог музыки прямо ответил, что нужен вход через Facebook. */
export function canReconnectViaFacebook(account: SocialAccountState | undefined): boolean {
  if (!account?.onReconnectFacebook || !account.username.trim()) return false;
  return account.musicAccess === "needs_facebook";
}

export type SocialAccounts = Partial<Record<SocialNetworkId, SocialAccountState>>;
