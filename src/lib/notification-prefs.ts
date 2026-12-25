/**
 * Настройки уведомлений кабинета: куда присылать (браузер, Telegram, почта) и о чём
 * (готовность видео и генераций, новый реферал, оплата реферала).
 * Хранятся в profiles.settings.notifications (JSONB), без отдельной миграции.
 * Общий модуль для браузера и сервера.
 */

export const NOTIFICATION_CHANNELS = ["push", "telegram", "email"] as const;
export const NOTIFICATION_EVENTS = ["videoReady", "referralSignup", "referralPayment"] as const;

export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];
export type NotificationEvent = (typeof NOTIFICATION_EVENTS)[number];

export type NotificationPrefs = {
  channels: Record<NotificationChannel, boolean>;
  events: Record<NotificationEvent, boolean>;
  /** Язык писем и сообщений, выбранный в кабинете при сохранении настроек. */
  lang: "ru" | "en";
};

export const NOTIFICATION_SETTINGS_KEY = "notifications";

/** Пока пользователь ничего не сохранял: все каналы и все события включены. */
export function defaultNotificationPrefs(): NotificationPrefs {
  return {
    channels: { push: true, telegram: true, email: true },
    events: { videoReady: true, referralSignup: true, referralPayment: true },
    lang: "ru",
  };
}

function bool(v: unknown, fallback: boolean): boolean {
  return typeof v === "boolean" ? v : fallback;
}

/** Разбирает profiles.settings целиком; отсутствующие поля берут значение по умолчанию. */
export function parseNotificationPrefs(settings: unknown): NotificationPrefs {
  const d = defaultNotificationPrefs();
  if (!settings || typeof settings !== "object") return d;
  const raw = (settings as Record<string, unknown>)[NOTIFICATION_SETTINGS_KEY];
  if (!raw || typeof raw !== "object") return d;
  const o = raw as Record<string, unknown>;
  const ch = (o["channels"] && typeof o["channels"] === "object" ? o["channels"] : {}) as Record<
    string,
    unknown
  >;
  const ev = (o["events"] && typeof o["events"] === "object" ? o["events"] : {}) as Record<
    string,
    unknown
  >;
  return {
    channels: {
      push: bool(ch["push"], d.channels.push),
      telegram: bool(ch["telegram"], d.channels.telegram),
      email: bool(ch["email"], d.channels.email),
    },
    events: {
      videoReady: bool(ev["videoReady"], d.events.videoReady),
      referralSignup: bool(ev["referralSignup"], d.events.referralSignup),
      referralPayment: bool(ev["referralPayment"], d.events.referralPayment),
    },
    lang: o["lang"] === "en" ? "en" : "ru",
  };
}

/** Проверяет то, что прислал браузер при сохранении. null - неверные данные. */
export function sanitizeNotificationPrefs(input: unknown): NotificationPrefs | null {
  if (!input || typeof input !== "object") return null;
  const o = input as Record<string, unknown>;
  if (!o["channels"] || typeof o["channels"] !== "object") return null;
  if (!o["events"] || typeof o["events"] !== "object") return null;
  return parseNotificationPrefs({ [NOTIFICATION_SETTINGS_KEY]: o });
}

/** Возвращает новые profiles.settings с записанными настройками уведомлений, не трогая остальное. */
export function mergeNotificationPrefs(
  settings: unknown,
  prefs: NotificationPrefs,
): Record<string, unknown> {
  const base =
    settings && typeof settings === "object" && !Array.isArray(settings)
      ? { ...(settings as Record<string, unknown>) }
      : {};
  base[NOTIFICATION_SETTINGS_KEY] = {
    channels: { ...prefs.channels },
    events: { ...prefs.events },
    lang: prefs.lang,
  };
  return base;
}

/** Какие каналы получат событие. Пустой список - ничего не отправляем. */
export function channelsForEvent(
  prefs: NotificationPrefs,
  event: NotificationEvent,
): NotificationChannel[] {
  if (!prefs.events[event]) return [];
  return NOTIFICATION_CHANNELS.filter((c) => prefs.channels[c]);
}

/** Почта аккаунта с маской: a***@example.com. */
export function maskEmail(email: string | null | undefined): string | null {
  if (!email || !email.includes("@")) return null;
  const [local = "", domain = ""] = email.split("@");
  const head = local.slice(0, 1);
  return head + "***@" + domain;
}
