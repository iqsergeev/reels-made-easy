import { createContext, useContext } from "react";
import type { SocialAddonState } from "@/lib/social-networks";

/**
 * Модуль Zernio в «Модули» (для всех пользователей): связь карточки модуля с уже существующим
 * подключением соцсетей кабинета (social_accounts + profiles, startInstagramConnect, disconnectSocial).
 * Кабинет отдаёт список аккаунтов и обработчики, карточка ничего не хранит сама.
 */
export type ZernioLivePlatform = "instagram" | "tiktok" | "facebook";

export type ZernioLiveAccount = {
  /** id аккаунта; у основного аккаунта без записи в social_accounts и у Facebook - "legacy:<сеть>". */
  id: string;
  platform: ZernioLivePlatform;
  username: string;
  /** Основной аккаунт сети. */
  primary: boolean;
  /** Когда аккаунт подключён (ISO, social_accounts.connected_at). Пусто - даты нет (старое подключение из профиля, Facebook). */
  connectedAt?: string;
  /** Автопилот ставит ролики в этот аккаунт; у аккаунтов без записи в social_accounts переключателя нет. */
  autopilot?: boolean;
  /** Доплата за аккаунт (если включена): статус и «Оплатить». */
  addon?: SocialAddonState;
};

export type ZernioLiveResult = { ok: true } | { ok: false; error: string | null };

/** Ключ Zernio пользователя: loading - читаем, set - свой ключ сохранён, none - ключа нет. */
export type ZernioKeyUi = {
  status: "loading" | "set" | "none";
  /** Маска «sk_••••1234»; сам ключ в браузер не приходит. */
  mask: string | null;
  save: (raw: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  remove: () => Promise<boolean>;
};

export type ZernioModuleLive = {
  /** Ключ Zernio: без него подключить аккаунт нельзя (у админов тоже). Нет поля - ключ не требуется (макет). */
  key?: ZernioKeyUi;
  accounts: ZernioLiveAccount[];
  /** Открыть вход в соцсеть в новой вкладке (тот же поток, что в «Социальных сетях»). Ошибка - текст для клиента. */
  connect: (platform: ZernioLivePlatform, another: boolean) => Promise<ZernioLiveResult>;
  /** «Отключить» - серверная функция отключения из «Социальных сетей». */
  disconnect: (account: ZernioLiveAccount) => Promise<ZernioLiveResult>;
  /** Открыть вкладку Zernio в кабинете (клик по карточке модуля). */
  openTab?: () => void;
  /** Автопилот в аккаунт: включить или выключить (серверная функция из «Социальных сетей»). */
  toggleAutopilot?: (account: ZernioLiveAccount, on: boolean) => void;
  /** Аккаунт, у которого сейчас идёт переключение автопилота. */
  busyAccountId?: string | null;
  /** Перечитать подключённые аккаунты (опрос после входа в новой вкладке). */
  refresh: () => Promise<void>;
  /** TikTok и Facebook подключаются по подписке - без неё ведём в оформление. */
  locked: Partial<Record<ZernioLivePlatform, boolean>>;
  onUpgrade: () => void;
  /** Возврат из входа (?ig=modules) в этой вкладке: чем закончился. */
  returned: { platform: ZernioLivePlatform; username: string; ok: boolean; token: object } | null;
  returnError: string | null;
  /** Аккаунт TikTok из профиля пользователя уже записан за другим пользователем xReels. */
  tiktokForeign?: boolean;
  busy: boolean;
};

export const ZernioModuleLiveContext = createContext<ZernioModuleLive | null>(null);

export function useZernioModuleLive(): ZernioModuleLive | null {
  return useContext(ZernioModuleLiveContext);
}

type LinkItem = {
  id: string;
  platform: string;
  username: string;
  primary: boolean;
  connectedAt?: string;
  autopilot?: boolean;
};

/** Все подключённые аккаунты: social_accounts плюс основные из профиля, если их там ещё нет. */
export function buildZernioLiveAccounts(
  socialAccounts: LinkItem[],
  primary: {
    instagram?: { username: string } | null;
    tiktok?: { username: string } | null;
    facebook?: { pageName: string } | null;
  },
): ZernioLiveAccount[] {
  const list: ZernioLiveAccount[] = socialAccounts
    .filter((a) => a.platform === "instagram" || a.platform === "tiktok")
    .map((a) => ({
      id: a.id,
      platform: a.platform as ZernioLivePlatform,
      username: a.username,
      primary: a.primary,
      ...(a.connectedAt ? { connectedAt: a.connectedAt } : {}),
      ...(a.autopilot !== undefined ? { autopilot: a.autopilot } : {}),
    }));
  for (const platform of ["instagram", "tiktok"] as const) {
    const p = primary[platform];
    if (!p) continue;
    const name = p.username.trim().toLowerCase();
    if (
      list.some(
        (a) => a.platform === platform && (a.primary || a.username.trim().toLowerCase() === name),
      )
    )
      continue;
    list.unshift({ id: `legacy:${platform}`, platform, username: p.username, primary: true });
  }
  if (primary.facebook) {
    list.push({
      id: "legacy:facebook",
      platform: "facebook",
      username: primary.facebook.pageName,
      primary: true,
    });
  }
  return list;
}

export function zernioAccountKey(a: { platform: string; id: string }): string {
  return `${a.platform}:${a.id}`;
}
