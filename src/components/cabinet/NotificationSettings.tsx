import { useEffect, useState } from "react";
import { useLang } from "@/lib/i18n";
import { disablePush, enablePush, getPushState, type PushState } from "@/lib/push-client";
import {
  defaultNotificationPrefs,
  maskEmail,
  type NotificationChannel,
  type NotificationEvent,
  type NotificationPrefs,
} from "@/lib/notification-prefs";
import {
  getNotificationSettings,
  saveNotificationSettings,
  type NotificationSettingsView,
} from "@/lib/notification-settings.functions";
import { useTelegramActions } from "./telegram-status";

const COPY = {
  ru: {
    title: "Уведомления",
    lead: "Выбери, куда и о чём тебе присылать уведомления.",
    channels: "Куда присылать",
    push: "Браузерные пуши",
    pushOn: "Включены в этом браузере",
    pushOff: "Выключены в этом браузере",
    pushEnable: "Включить в этом браузере",
    pushDenied:
      "Уведомления запрещены в настройках браузера. Разреши их для xreels.one и попробуй снова.",
    pushUnsupported:
      "Этот браузер не поддерживает уведомления. На iPhone добавь xReels на экран «Домой» и открой оттуда.",
    telegram: "Telegram",
    telegramLinked: "Бот @",
    telegramNotLinked: "Telegram пока не подключён. Подключи бота @",
    telegramNotLinkedEnd: ", и уведомления будут приходить туда.",
    telegramConnect: "Подключить Telegram",
    email: "Почта",
    emailTo: "Письма придут на ",
    emailNone: "У аккаунта нет почты",
    events: "О чём сообщать",
    videoReady: "Готовность видео и генераций",
    referralSignup: "Новый реферал - регистрация по твоей ссылке",
    referralPayment: "Оплата реферала и начисление вознаграждения",
    saved: "Сохранено",
    saveError: "Не удалось сохранить. Попробуй ещё раз.",
  },
  en: {
    title: "Notifications",
    lead: "Choose where and about what you get notifications.",
    channels: "Where to send",
    push: "Browser push",
    pushOn: "On in this browser",
    pushOff: "Off in this browser",
    pushEnable: "Turn on in this browser",
    pushDenied:
      "Notifications are blocked in the browser settings. Allow them for xreels.one and try again.",
    pushUnsupported:
      "This browser does not support notifications. On iPhone add xReels to the Home Screen and open it from there.",
    telegram: "Telegram",
    telegramLinked: "Bot @",
    telegramNotLinked: "Telegram is not connected yet. Connect the @",
    telegramNotLinkedEnd: " bot and notifications will arrive there.",
    telegramConnect: "Connect Telegram",
    email: "Email",
    emailTo: "Emails will go to ",
    emailNone: "This account has no email",
    events: "What to tell you about",
    videoReady: "Video and generation ready",
    referralSignup: "New referral - sign-up with your link",
    referralPayment: "Referral payment and reward",
    saved: "Saved",
    saveError: "Could not save. Try again.",
  },
} as const;

function Toggle({
  checked,
  disabled,
  label,
  testId,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  testId: string;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="flex min-h-10 cursor-pointer items-center gap-3 text-[15px] text-foreground">
      <input
        type="checkbox"
        role="switch"
        data-testid={testId}
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="size-4 shrink-0 accent-foreground disabled:cursor-not-allowed"
      />
      <span className="min-w-0 leading-snug">{label}</span>
    </label>
  );
}

/** Единый блок «Уведомления» в настройках аккаунта: каналы доставки и события. */
export function NotificationSettings() {
  const { lang } = useLang();
  const uiLang = lang === "en" ? "en" : "ru";
  const c = COPY[uiLang];
  const [view, setView] = useState<NotificationSettingsView | null>(null);
  const [prefs, setPrefs] = useState<NotificationPrefs>(defaultNotificationPrefs());
  const [push, setPush] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<"saved" | "error" | null>(null);
  const tg = useTelegramActions("");

  useEffect(() => {
    let alive = true;
    void getNotificationSettings()
      .then((v) => {
        if (!alive) return;
        setView(v);
        setPrefs(v.prefs);
      })
      .catch(() => undefined);
    void getPushState().then((s) => {
      if (alive) setPush(s);
    });
    return () => {
      alive = false;
    };
  }, []);

  async function save(next: NotificationPrefs) {
    const withLang: NotificationPrefs = { ...next, lang: uiLang };
    setPrefs(withLang);
    setNote(null);
    try {
      const res = await saveNotificationSettings({ data: withLang });
      setNote(res.ok ? "saved" : "error");
    } catch {
      setNote("error");
    }
  }

  function setChannel(channel: NotificationChannel, value: boolean) {
    void save({ ...prefs, channels: { ...prefs.channels, [channel]: value } });
  }

  function setEvent(event: NotificationEvent, value: boolean) {
    void save({ ...prefs, events: { ...prefs.events, [event]: value } });
  }

  async function onPush(next: boolean) {
    setBusy(true);
    try {
      if (next) {
        const s = await enablePush(uiLang);
        setPush(s);
        if (s === "on") await save({ ...prefs, channels: { ...prefs.channels, push: true } });
      } else {
        await save({ ...prefs, channels: { ...prefs.channels, push: false } });
      }
    } catch {
      setPush(await getPushState());
    } finally {
      setBusy(false);
    }
  }

  async function onPushEnableBrowser() {
    setBusy(true);
    try {
      const s = await enablePush(uiLang);
      setPush(s);
      if (s === "on" && !prefs.channels.push)
        await save({ ...prefs, channels: { ...prefs.channels, push: true } });
    } catch {
      setPush(await getPushState());
    } finally {
      setBusy(false);
    }
  }

  const pushBlocked = push === "unsupported" || push === "denied";
  const pushChecked = prefs.channels.push && push === "on";
  const linked = Boolean(view?.telegramLinked || tg.linked);
  const bot = view?.telegramBot ?? (tg.status?.available ? tg.status.bot : "x_reels_bot");
  const masked = maskEmail(view?.email);

  const pushStatus =
    push === "denied"
      ? c.pushDenied
      : push === "unsupported"
        ? c.pushUnsupported
        : push === "on"
          ? c.pushOn
          : c.pushOff;

  return (
    <section
      id="settings-push"
      className="mt-8 scroll-mt-4"
      aria-labelledby="settings-notifications-title"
      data-testid="settings-notifications"
    >
      <h2 id="settings-notifications-title" className="text-[17px]">
        {c.title}
      </h2>
      <div className="mt-4 max-w-[720px] rounded-2xl border border-border bg-card p-4 sm:p-5">
        <p className="text-sm text-muted-foreground">{c.lead}</p>

        <h3 className="mt-4 text-[13px] font-semibold text-muted-foreground">{c.channels}</h3>
        <div className="mt-2 space-y-3">
          <div>
            <Toggle
              testId="notify-channel-push"
              label={c.push}
              checked={pushChecked}
              disabled={busy || push === null || pushBlocked}
              onChange={(v) => void onPush(v)}
            />
            <p className="ml-7 text-[13px] text-muted-foreground" data-testid="notify-push-status">
              {pushStatus}
            </p>
            {prefs.channels.push && push === "off" && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void onPushEnableBrowser()}
                className="ml-7 mt-2 inline-flex h-8 cursor-pointer items-center rounded-full border border-border bg-background px-3 text-[13px] font-medium hover:bg-muted disabled:opacity-50"
              >
                {c.pushEnable}
              </button>
            )}
          </div>

          <div>
            <Toggle
              testId="notify-channel-telegram"
              label={c.telegram}
              checked={prefs.channels.telegram}
              disabled={!linked}
              onChange={(v) => setChannel("telegram", v)}
            />
            {linked ? (
              <p className="ml-7 text-[13px] text-muted-foreground">
                {c.telegramLinked}
                {bot}
              </p>
            ) : (
              <div className="ml-7">
                <p className="text-[13px] text-muted-foreground">
                  {c.telegramNotLinked}
                  {bot}
                  {c.telegramNotLinkedEnd}
                </p>
                <button
                  type="button"
                  data-testid="notify-telegram-connect"
                  onClick={() =>
                    document
                      .getElementById("settings-telegram")
                      ?.scrollIntoView({ behavior: "smooth", block: "start" })
                  }
                  className="mt-2 inline-flex h-8 cursor-pointer items-center rounded-full border border-border bg-background px-3 text-[13px] font-medium hover:bg-muted"
                >
                  {c.telegramConnect}
                </button>
              </div>
            )}
          </div>

          <div>
            <Toggle
              testId="notify-channel-email"
              label={c.email}
              checked={prefs.channels.email}
              disabled={!masked}
              onChange={(v) => setChannel("email", v)}
            />
            <p
              className="ml-7 text-[13px] text-muted-foreground"
              data-testid="notify-email-address"
            >
              {masked ? c.emailTo + masked : c.emailNone}
            </p>
          </div>
        </div>

        <h3 className="mt-5 text-[13px] font-semibold text-muted-foreground">{c.events}</h3>
        <div className="mt-2 space-y-2">
          <Toggle
            testId="notify-event-video"
            label={c.videoReady}
            checked={prefs.events.videoReady}
            onChange={(v) => setEvent("videoReady", v)}
          />
          <Toggle
            testId="notify-event-referral-signup"
            label={c.referralSignup}
            checked={prefs.events.referralSignup}
            onChange={(v) => setEvent("referralSignup", v)}
          />
          <Toggle
            testId="notify-event-referral-payment"
            label={c.referralPayment}
            checked={prefs.events.referralPayment}
            onChange={(v) => setEvent("referralPayment", v)}
          />
        </div>

        {note && (
          <p role="status" className="mt-3 text-[13px] text-muted-foreground">
            {note === "saved" ? c.saved : c.saveError}
          </p>
        )}
      </div>
    </section>
  );
}
