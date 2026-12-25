import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { useLang } from "@/lib/i18n";
import { enablePush, getPushState, hidePushHint, pushHintHidden } from "@/lib/push-client";

const COPY = {
  ru: {
    text: "Сообщить, когда видео будет готово? Пришлём «Видео готово - от OKI».",
    enable: "Включить",
    hide: "Скрыть подсказку",
  },
  en: {
    text: 'Tell you when the video is ready? We will send "Video is ready - from OKI".',
    enable: "Turn on",
    hide: "Hide hint",
  },
} as const;

const EVENT = "xreels-video-generation-started";

/** Вызвать после успешного запуска генерации видео. */
export function signalVideoGenerationStarted(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT));
}

/** Ненавязчивая подсказка включить уведомления после запуска генерации видео. */
export function PushNotifyHint() {
  const { lang } = useLang();
  const c = COPY[lang === "en" ? "en" : "ru"];
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onStart = () => {
      if (pushHintHidden()) return;
      void getPushState().then((s) => {
        if (s === "off") setShow(true);
      });
    };
    window.addEventListener(EVENT, onStart);
    return () => window.removeEventListener(EVENT, onStart);
  }, []);

  if (!show) return null;
  return (
    <div
      data-testid="push-notify-hint"
      className="mt-2 flex min-w-0 items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-[13px] text-foreground"
    >
      <span className="min-w-0 flex-1 leading-snug">{c.text}</span>
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void enablePush(lang === "en" ? "en" : "ru")
            .catch(() => undefined)
            .finally(() => {
              setBusy(false);
              setShow(false);
            });
        }}
        className="inline-flex h-8 shrink-0 cursor-pointer items-center rounded-full border border-border bg-background px-3 text-[13px] font-medium hover:bg-muted disabled:opacity-50"
      >
        {c.enable}
      </button>
      <button
        type="button"
        aria-label={c.hide}
        onClick={() => {
          hidePushHint();
          setShow(false);
        }}
        className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}
