/**
 * «Живой разговор» с OKI (1.418): потоковый голос, ответ звучит сразу, OKI можно перебить.
 * Открывается из меню настроек разговора (только платным). Если живой режим не поднялся - обычный разговор
 * (текст + озвучка) работает как раньше.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Mic, MicOff, Phone } from "lucide-react";
import { useLang } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { OkiLiveSession, type OkiLiveEnd, type OkiLiveState } from "@/lib/oki-live-client";
import { startOkiLive } from "@/lib/oki-live.functions";

export const OKI_LIVE_OPEN_EVENT = "oki-live-open";

const TEXT = {
  ru: {
    title: "Живой разговор",
    connecting: "Подключаюсь...",
    listening: "Слушаю - говори",
    thinking: "Обрабатываю...",
    speaking: "Говорю - можешь перебить",
    mute: "Выключить микрофон",
    unmute: "Включить микрофон",
    hangup: "Завершить разговор",
    left: "Осталось",
    close: "Закрыть",
    ended: {
      user: "Разговор завершён.",
      limit: "Время разговора закончилось. Можно начать новый.",
      daily_limit: "На сегодня живой разговор закончился. Обычный разговор работает как раньше.",
      busy: "Живой разговор уже идёт в другой вкладке.",
      error: "Голос временно недоступен. Попробуй чуть позже.",
      subscription: "Живой разговор доступен на подписке.",
      mic: "Нет доступа к микрофону. Разреши его в браузере.",
    },
  },
  en: {
    title: "Live talk",
    connecting: "Connecting...",
    listening: "Listening - go ahead",
    thinking: "Processing...",
    speaking: "Speaking - you can interrupt",
    mute: "Mute microphone",
    unmute: "Unmute microphone",
    hangup: "End talk",
    left: "Left",
    close: "Close",
    ended: {
      user: "Talk ended.",
      limit: "Talk time is over. You can start a new one.",
      daily_limit: "Live talk is over for today. Regular voice still works.",
      busy: "Live talk is already running in another tab.",
      error: "Voice is temporarily unavailable. Try again a bit later.",
      subscription: "Live talk is part of the subscription.",
      mic: "No microphone access. Allow it in the browser.",
    },
  },
};

type EndKey = OkiLiveEnd | "subscription" | "mic";

function fmt(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
}

export function OkiLiveTalk() {
  const { lang } = useLang();
  const t = TEXT[lang === "en" ? "en" : "ru"];
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<OkiLiveState>("connecting");
  const [end, setEnd] = useState<EndKey | null>(null);
  const [muted, setMuted] = useState(false);
  const [left, setLeft] = useState<number | null>(null);
  const [level, setLevel] = useState(0);
  const sessionRef = useRef<OkiLiveSession | null>(null);
  const deadlineRef = useRef(0);

  useEffect(() => {
    const onOpen = () => {
      if (sessionRef.current) return;
      setOpen(true);
      setEnd(null);
      setMuted(false);
      setLeft(null);
      setState("connecting");
      // Звук и микрофон - синхронно в нажатии, иначе Safari и iOS держат их выключенными.
      const s = makeSession();
      try {
        s.prepare();
      } catch {
        /* старый браузер - ошибку покажет start */
      }
      void begin(s);
    };
    window.addEventListener(OKI_LIVE_OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OKI_LIVE_OPEN_EVENT, onOpen);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => sessionRef.current?.stop(), []);

  useEffect(() => {
    if (!open || end || left === null) return;
    const id = window.setInterval(() => {
      setLeft(Math.max(0, (deadlineRef.current - Date.now()) / 1000));
    }, 500);
    return () => window.clearInterval(id);
  }, [open, end, left === null]);

  function makeSession(): OkiLiveSession {
    return new OkiLiveSession({
      onState: setState,
      onLevel: (l) => setLevel(l),
      onMaxSeconds: (sec) => {
        deadlineRef.current = Date.now() + sec * 1000;
        setLeft(sec);
      },
      onEnd: (reason) => {
        sessionRef.current = null;
        setEnd(reason);
      },
    });
  }

  async function begin(s: OkiLiveSession) {
    sessionRef.current = s;
    let res: Awaited<ReturnType<typeof startOkiLive>>;
    try {
      res = await startOkiLive();
    } catch {
      res = { ok: false, error: "unavailable" };
    }
    if (!res.ok) {
      sessionRef.current = null;
      s.stop();
      setEnd(res.error === "subscription" ? "subscription" : "error");
      setState("error");
      return;
    }
    try {
      await s.start(res.url);
    } catch (e) {
      sessionRef.current = null;
      s.stop();
      const name = (e as { name?: string } | null)?.name ?? "";
      setEnd(name === "NotAllowedError" || name === "NotFoundError" ? "mic" : "error");
      setState("error");
    }
  }

  function hangup() {
    sessionRef.current?.stop();
    sessionRef.current = null;
    setOpen(false);
  }

  if (!open || typeof document === "undefined") return null;
  const status = end ? t.ended[end] : t[state === "ended" || state === "error" ? "connecting" : state];
  const live = !end;
  return createPortal(
    <div
      className="pointer-events-none fixed inset-x-0 top-[max(0.5rem,env(safe-area-inset-top))] z-[95] flex w-full min-w-0 justify-center px-2"
      data-testid="oki-live-root"
    >
      <div
        role="region"
        aria-label={t.title}
        data-testid="oki-live"
        data-state={end ? "ended" : state}
        className="pointer-events-auto flex w-full min-w-0 max-w-[min(36rem,100%)] items-center gap-3 rounded-[28px] border border-white/10 bg-[#1c1c1e] px-3 py-2.5 text-white shadow-[0_12px_40px_rgba(0,0,0,0.45)]"
      >
        <span
          aria-hidden="true"
          className={cn(
            "relative ml-1 inline-flex size-3 shrink-0 rounded-full",
            end ? "bg-white/30" : state === "speaking" ? "bg-[#30d158]" : "bg-white",
          )}
          style={live && state === "listening" ? { transform: "scale(" + (1 + Math.min(1, level * 3) * 0.8) + ")" } : undefined}
        />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14px] font-semibold leading-tight">{t.title}</div>
          <div className="text-[13px] leading-snug text-white/70" data-testid="oki-live-status" aria-live="polite">
            {status}
            {live && left !== null && (
              <span className="ml-1 whitespace-nowrap text-white/50" data-testid="oki-live-left">
                - {t.left} {fmt(left)}
              </span>
            )}
          </div>
        </div>
        {live ? (
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              data-testid="oki-live-mic"
              aria-label={muted ? t.unmute : t.mute}
              aria-pressed={muted}
              title={muted ? t.unmute : t.mute}
              onClick={() => {
                const next = !muted;
                setMuted(next);
                sessionRef.current?.setMuted(next);
              }}
              className={cn(
                "inline-flex size-11 cursor-pointer items-center justify-center rounded-full transition-colors",
                muted ? "bg-white text-black" : "bg-white/10 text-white hover:bg-white/16",
              )}
            >
              {muted ? <MicOff className="size-[18px]" aria-hidden="true" /> : <Mic className="size-[18px]" aria-hidden="true" />}
            </button>
            <button
              type="button"
              data-testid="oki-live-hangup"
              aria-label={t.hangup}
              title={t.hangup}
              onClick={hangup}
              className="inline-flex size-11 cursor-pointer items-center justify-center rounded-full bg-[#ff3b30] text-white hover:bg-[#e0352b]"
            >
              <Phone className="size-[18px] rotate-[135deg]" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            data-testid="oki-live-close"
            onClick={hangup}
            className="shrink-0 cursor-pointer rounded-full bg-white/10 px-4 py-2 text-[14px] text-white hover:bg-white/16"
          >
            {t.close}
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}
