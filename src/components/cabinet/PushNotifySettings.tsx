import { useEffect, useState } from "react";
import { useLang } from "@/lib/i18n";
import { disablePush, enablePush, getPushState, type PushState } from "@/lib/push-client";

const COPY = {
  ru: {
    title: "Уведомления о готовности видео",
    label: "Сообщать, когда видео готово",
    note: "Пришлём уведомление «Видео готово - от OKI» в этот браузер, нажатие откроет «Мой контент». Если ты подключил Telegram, дубль придёт и туда.",
    denied:
      "Уведомления запрещены в настройках браузера. Разреши их для xreels.one и попробуй снова.",
    unsupported:
      "Этот браузер не поддерживает уведомления. На iPhone добавь xReels на экран «Домой» и открой оттуда.",
  },
  en: {
    title: "Video ready notifications",
    label: "Tell me when a video is ready",
    note: 'We will send a "Video is ready - from OKI" notification to this browser; tapping it opens My content. If you connected Telegram, a copy goes there too.',
    denied:
      "Notifications are blocked in the browser settings. Allow them for xreels.one and try again.",
    unsupported:
      "This browser does not support notifications. On iPhone add xReels to the Home Screen and open it from there.",
  },
} as const;

/** Переключатель «Уведомления о готовности видео» в настройках аккаунта. */
export function PushNotifySettings() {
  const { lang } = useLang();
  const c = COPY[lang === "en" ? "en" : "ru"];
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void getPushState().then((s) => {
      if (alive) setState(s);
    });
    return () => {
      alive = false;
    };
  }, []);

  async function onChange(next: boolean) {
    setBusy(true);
    try {
      const s = next ? await enablePush(lang === "en" ? "en" : "ru") : await disablePush();
      setState(s);
    } catch {
      setState(await getPushState());
    } finally {
      setBusy(false);
    }
  }

  const blocked = state === "unsupported" || state === "denied";
  return (
    <section id="settings-push" className="scroll-mt-20" aria-label={c.title}>
      <h2 className="mt-7 text-[17px]">{c.title}</h2>
      <div className="mt-4 max-w-[720px] rounded-lg border border-border bg-card p-4 sm:p-5">
        <label className="flex min-h-10 cursor-pointer items-center gap-3 text-[15px] text-foreground">
          <input
            type="checkbox"
            data-testid="push-notify-toggle"
            checked={state === "on"}
            disabled={busy || state === null || blocked}
            onChange={(e) => void onChange(e.target.checked)}
            className="size-4 shrink-0 accent-foreground"
          />
          <span className="min-w-0 leading-snug">{c.label}</span>
        </label>
        <p className="mt-3 text-sm text-muted-foreground">
          {state === "denied" ? c.denied : state === "unsupported" ? c.unsupported : c.note}
        </p>
      </div>
    </section>
  );
}
