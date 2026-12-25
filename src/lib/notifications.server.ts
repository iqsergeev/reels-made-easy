/**
 * Единые уведомления xReels: браузер (Web Push), Telegram (@x_reels_bot) и почта.
 * Каналы и события берутся из настроек пользователя (profiles.settings.notifications).
 * Одно уведомление на событие: ключ занимается в telegram_outbox (user_id, key).
 * Всё best-effort: любая ошибка ловится здесь и не ломает генерацию, регистрацию или оплату.
 */
import { adminDb, claimOutbox, linkByUser, setBlocked, type TgDb } from "./telegram/store.server";
import { createTelegramApi, sendTgMessage } from "./telegram/api.server";
import { telegramConfig } from "./telegram/config.server";
import { SITE_URL } from "./telegram/format";
import {
  PUSH_BADGE,
  PUSH_ICON,
  PUSH_TABLE,
  vapidConfig,
  type NotifyLang,
  type PushSubRow,
  type VapidConfig,
} from "./video-ready-notify.server";
import {
  channelsForEvent,
  parseNotificationPrefs,
  type NotificationEvent,
  type NotificationPrefs,
} from "./notification-prefs";
import {
  notificationEmailHtml,
  sendSmtpMail,
  smtpConfig,
  type MailMessage,
} from "./notification-mail.server";

export const REFERRAL_PATH = "/cabinet?section=referral";
export const CONTENT_PATH = "/cabinet?section=content";

export type EventText = {
  title: string;
  body: string;
  button: string;
  path: string;
};

export function formatRub(amount: number, lang: NotifyLang): string {
  const rounded = Math.round(amount * 100) / 100;
  const text = new Intl.NumberFormat(lang === "en" ? "en-US" : "ru-RU", {
    minimumFractionDigits: Number.isInteger(rounded) ? 0 : 2,
    maximumFractionDigits: 2,
  })
    .format(rounded)
    .replace(/\u00a0|\u202f/g, " ");
  return text + " ₽";
}

export function eventText(
  event: NotificationEvent,
  lang: NotifyLang,
  data: { amountRub?: number } = {},
): EventText {
  const en = lang === "en";
  if (event === "videoReady") {
    return en
      ? {
          title: "Video is ready - from OKI",
          body: "Open My content to watch it.",
          button: "Open My content",
          path: CONTENT_PATH,
        }
      : {
          title: "Видео готово - от OKI",
          body: "Открой «Мой контент», чтобы посмотреть.",
          button: "Открыть «Мой контент»",
          path: CONTENT_PATH,
        };
  }
  if (event === "referralSignup") {
    return en
      ? {
          title: "New referral",
          body: "A new user signed up with your link.",
          button: "Open Invite a friend",
          path: REFERRAL_PATH,
        }
      : {
          title: "Новый реферал",
          body: "По твоей ссылке зарегистрировался новый пользователь.",
          button: "Открыть «Пригласи друга»",
          path: REFERRAL_PATH,
        };
  }
  const sum = formatRub(data.amountRub ?? 0, lang);
  return en
    ? {
        title: "Referral payment",
        body: "Your referral paid for a subscription - you earned " + sum + ".",
        button: "Open Invite a friend",
        path: REFERRAL_PATH,
      }
    : {
        title: "Оплата реферала",
        body: "Твой реферал оплатил подписку - тебе начислено " + sum + ".",
        button: "Открыть «Пригласи друга»",
        path: REFERRAL_PATH,
      };
}

export function eventPushPayload(t: EventText, tag: string): string {
  return JSON.stringify({
    title: t.title,
    body: t.body,
    icon: PUSH_ICON,
    badge: PUSH_BADGE,
    tag,
    data: { url: t.path },
  });
}

export function eventEmail(t: EventText, lang: NotifyLang): MailMessage & { subject: string } {
  const url = SITE_URL + t.path;
  const footer =
    lang === "en"
      ? "You can turn off email notifications in xReels account settings, in the Notifications block."
      : "Отключить письма можно в настройках аккаунта xReels, в блоке «Уведомления».";
  return {
    to: "",
    subject: t.title + " - xReels",
    text: t.title + "\n\n" + t.body + "\n\n" + t.button + ": " + url + "\n\n" + footer,
    html: notificationEmailHtml({
      title: t.title,
      body: t.body,
      buttonLabel: t.button,
      url,
      footer,
    }),
  };
}

export type NotifyDeps = {
  db: () => Promise<TgDb>;
  vapid: () => VapidConfig | null;
  sendPush: (sub: PushSubRow, payload: string, vapid: VapidConfig) => Promise<{ status: number }>;
  /** Отправка в Telegram привязанному чату. false - не привязан или не доставлено. */
  sendTelegram: (userId: string, t: EventText, db: TgDb) => Promise<boolean>;
  /** Почта аккаунта пользователя. */
  userEmail: (userId: string, db: TgDb) => Promise<string | null>;
  sendEmail: (msg: MailMessage) => Promise<boolean>;
  log?: (msg: string) => void;
};

async function defaultSendPush(
  sub: PushSubRow,
  payload: string,
  vapid: VapidConfig,
): Promise<{ status: number }> {
  const mod = (await import("web-push")) as unknown as Record<string, unknown>;
  const lib = (typeof mod["generateRequestDetails"] === "function" ? mod : mod["default"]) as {
    generateRequestDetails: (
      sub: { endpoint: string; keys: { p256dh: string; auth: string } },
      payload: string,
      opts: Record<string, unknown>,
    ) => { endpoint: string; method: string; headers: Record<string, string>; body: Buffer | null };
  };
  const details = lib.generateRequestDetails(
    { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
    payload,
    {
      vapidDetails: {
        subject: vapid.subject,
        publicKey: vapid.publicKey,
        privateKey: vapid.privateKey,
      },
      TTL: 60 * 60 * 24,
      urgency: "normal",
    },
  );
  const init: RequestInit = {
    method: details.method,
    headers: details.headers,
    signal: AbortSignal.timeout(15000),
  };
  if (details.body) init.body = new Uint8Array(details.body);
  const res = await fetch(details.endpoint, init);
  return { status: res.status };
}

async function defaultSendTelegram(userId: string, t: EventText, db: TgDb): Promise<boolean> {
  const cfg = telegramConfig();
  if (!cfg) return false;
  const link = await linkByUser(db, userId);
  if (!link || link.blocked) return false;
  const res = await sendTgMessage(createTelegramApi(cfg.token), link.chatId, {
    text: t.title === t.body ? t.body : t.title + "\n" + t.body,
    buttons: [[{ text: t.button, url: SITE_URL + t.path }]],
  });
  if (!res.ok && res.blocked) await setBlocked(db, userId, true);
  return res.ok;
}

async function defaultUserEmail(userId: string): Promise<string | null> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin.auth.admin.getUserById(userId);
    const email = data?.user?.email;
    return typeof email === "string" && email.includes("@") ? email : null;
  } catch {
    return null;
  }
}

export const realNotifyDeps: NotifyDeps = {
  db: adminDb,
  vapid: () => vapidConfig(),
  sendPush: defaultSendPush,
  sendTelegram: defaultSendTelegram,
  userEmail: (userId) => defaultUserEmail(userId),
  sendEmail: (msg) => sendSmtpMail(msg, smtpConfig()),
};

type AnyQ = {
  select(cols: string): AnyQ;
  eq(col: string, v: unknown): AnyQ;
  delete(): AnyQ;
  maybeSingle(): PromiseLike<{ data: Record<string, unknown> | null; error: unknown }>;
} & PromiseLike<{ data: Record<string, unknown>[] | null; error: unknown }>;

function table(db: TgDb, name: string): AnyQ {
  return db.from(name) as unknown as AnyQ;
}

export async function loadNotificationPrefs(db: TgDb, userId: string): Promise<NotificationPrefs> {
  try {
    const { data, error } = await table(db, "profiles")
      .select("settings")
      .eq("user_id", userId)
      .maybeSingle();
    if (error || !data) return parseNotificationPrefs(null);
    return parseNotificationPrefs(data["settings"]);
  } catch {
    return parseNotificationPrefs(null);
  }
}

async function listSubs(db: TgDb, userId: string): Promise<PushSubRow[]> {
  try {
    const { data, error } = await table(db, PUSH_TABLE)
      .select("endpoint, p256dh, auth, lang")
      .eq("user_id", userId);
    if (error || !data) return [];
    return data as unknown as PushSubRow[];
  } catch {
    return [];
  }
}

async function deleteSub(db: TgDb, endpoint: string): Promise<void> {
  try {
    await table(db, PUSH_TABLE).delete().eq("endpoint", endpoint);
  } catch {
    // не критично
  }
}

export type DeliveryResult = {
  skipped: boolean;
  reason?: "duplicate" | "event_off" | "no_channels" | "error";
  pushed: number;
  removed: number;
  telegram: boolean;
  email: boolean;
  channels: string[];
};

export type NotifyOptions = {
  /** Уникальный ключ события, например "gen:<id>" или "referral-paid:<payment>". */
  key: string;
  lang?: NotifyLang | null;
  amountRub?: number;
  /** false - Telegram не шлём (например, ролики сборки уже ушли в Telegram). */
  telegram?: boolean;
};

/**
 * Отправляет уведомление о событии по включённым у пользователя каналам.
 * Никогда не бросает исключений.
 */
export async function notifyUser(
  userId: string,
  event: NotificationEvent,
  opts: NotifyOptions,
  deps: NotifyDeps = realNotifyDeps,
): Promise<DeliveryResult> {
  const result: DeliveryResult = {
    skipped: false,
    pushed: 0,
    removed: 0,
    telegram: false,
    email: false,
    channels: [],
  };
  const log = deps.log ?? ((m: string) => console.error(m));
  try {
    if (!userId || !opts.key) return { ...result, skipped: true, reason: "error" };
    const db = await deps.db();
    // Готовность видео сохраняет прежний ключ из 1.650, чтобы не прислать повтор после обновления.
    const dedupe =
      event === "videoReady" ? "video-ready:" + opts.key : "notify:" + event + ":" + opts.key;
    const claimed = await claimOutbox(db, userId, dedupe.slice(0, 200));
    if (!claimed) return { ...result, skipped: true, reason: "duplicate" };

    const prefs = await loadNotificationPrefs(db, userId);
    if (!prefs.events[event]) return { ...result, skipped: true, reason: "event_off" };
    let channels = channelsForEvent(prefs, event);
    if (opts.telegram === false) channels = channels.filter((c) => c !== "telegram");
    result.channels = channels;
    if (!channels.length) return { ...result, skipped: true, reason: "no_channels" };

    const subs = channels.includes("push") ? await listSubs(db, userId) : [];
    const lang: NotifyLang =
      opts.lang ??
      (prefs.lang === "en" || (subs.length > 0 && subs.every((s) => s.lang === "en"))
        ? "en"
        : "ru");
    const text = eventText(
      event,
      lang,
      opts.amountRub !== undefined ? { amountRub: opts.amountRub } : {},
    );
    const tag = event + ":" + opts.key;

    const jobs: Promise<unknown>[] = [];
    const vapid = deps.vapid();
    if (vapid && subs.length) {
      for (const sub of subs) {
        const subLang: NotifyLang = opts.lang ?? (sub.lang === "en" ? "en" : lang);
        const subText =
          subLang === lang
            ? text
            : eventText(
                event,
                subLang,
                opts.amountRub !== undefined ? { amountRub: opts.amountRub } : {},
              );
        jobs.push(
          deps
            .sendPush(sub, eventPushPayload(subText, tag), vapid)
            .then(async (r) => {
              if (r.status === 404 || r.status === 410) {
                await deleteSub(db, sub.endpoint);
                result.removed++;
              } else if (r.status >= 200 && r.status < 300) {
                result.pushed++;
              } else {
                log("push send failed: " + r.status);
              }
            })
            .catch(() => log("push send failed: network")),
        );
      }
    }
    if (channels.includes("telegram")) {
      jobs.push(
        deps
          .sendTelegram(userId, text, db)
          .then((ok) => {
            result.telegram = ok;
          })
          .catch(() => log("telegram notify failed")),
      );
    }
    if (channels.includes("email")) {
      jobs.push(
        (async () => {
          const to = await deps.userEmail(userId, db);
          if (!to) return;
          const mail = eventEmail(text, lang);
          result.email = await deps.sendEmail({ ...mail, to });
        })().catch(() => log("email notify failed")),
      );
    }
    await Promise.all(jobs);
  } catch (e) {
    log("notify failed: " + (e instanceof Error ? e.name : "error"));
    result.reason = "error";
  }
  return result;
}

/** Запуск в фоне: основной поток не ждёт отправку. */
export function notifyUserInBackground(
  userId: string,
  event: NotificationEvent,
  opts: NotifyOptions,
): void {
  void notifyUser(userId, event, opts).catch(() => undefined);
}

/** Пригласивший для нового реферала. */
export async function referrerOf(db: TgDb, referredUserId: string): Promise<string | null> {
  try {
    const { data, error } = await table(db, "referrals")
      .select("referrer_user_id")
      .eq("referred_user_id", referredUserId)
      .maybeSingle();
    if (error || !data) return null;
    const id = data["referrer_user_id"];
    return typeof id === "string" ? id : null;
  } catch {
    return null;
  }
}

/** Новый реферал привязан: сообщаем пригласившему. */
export async function notifyReferralSignup(
  referredUserId: string,
  deps: NotifyDeps = realNotifyDeps,
): Promise<void> {
  try {
    const db = await deps.db();
    const referrer = await referrerOf(db, referredUserId);
    if (!referrer || referrer === referredUserId) return;
    await notifyUser(
      referrer,
      "referralSignup",
      { key: "referral-signup:" + referredUserId },
      deps,
    );
  } catch {
    console.error("referral signup notify failed");
  }
}

/** Начисление записано: сообщаем пригласившему сумму вознаграждения. */
export async function notifyReferralPayment(
  paymentId: string,
  deps: NotifyDeps = realNotifyDeps,
): Promise<void> {
  try {
    const db = await deps.db();
    const { data, error } = await table(db, "referral_ledger")
      .select("referrer_user_id, amount, entry_type")
      .eq("payment_id", paymentId)
      .eq("entry_type", "accrual")
      .maybeSingle();
    if (error || !data) return;
    const referrer = data["referrer_user_id"];
    const amount = Number(data["amount"]);
    if (typeof referrer !== "string" || !Number.isFinite(amount)) return;
    await notifyUser(
      referrer,
      "referralPayment",
      { key: "referral-paid:" + paymentId, amountRub: amount },
      deps,
    );
  } catch {
    console.error("referral payment notify failed");
  }
}

/** В фоне, с ограничением по времени ожидания вызывающего кода нет: вызывающий не ждёт. */
export function notifyReferralSignupInBackground(referredUserId: string): void {
  void notifyReferralSignup(referredUserId).catch(() => undefined);
}

export function notifyReferralPaymentInBackground(paymentId: string): void {
  void notifyReferralPayment(paymentId).catch(() => undefined);
}
