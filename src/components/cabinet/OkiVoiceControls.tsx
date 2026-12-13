import { useEffect, useRef, useState, useSyncExternalStore, type ComponentProps } from "react";
import { VoiceDictationButton } from "./VoiceDictationButton";
import { COMPOSER_BTN, COMPOSER_BTN_ON } from "@/lib/composer-buttons";
import { AudioLines, LoaderCircle, Mic, Volume2, VolumeX } from "lucide-react";
import { useT } from "@/lib/cabinet-i18n";
import { getOkiVoiceStatus } from "@/lib/oki-voice.functions";
import {
  onOkiSpeechEnded,
  readAutoplay,
  subscribeAutoplay,
  speakOkiText,
  stopOkiSpeech,
  takeForceNextOkiAutoplay,
  unlockOkiAudio,
  wasOkiAutoplayHandled,
  writeAutoplay,
} from "@/lib/oki-voice-client";
import { playOkiStartSfx } from "@/lib/oki-sfx";
import { getOkiVoiceSession, primeOkiVoiceMic, startOkiVoiceSession, subscribeOkiVoiceSession, type OkiCallState, type OkiVoiceSource } from "@/lib/oki-voice-session";
import { cn } from "@/lib/utils";

type VoiceAvail = "unknown" | "off" | "on";

let cachedAvail: VoiceAvail = "unknown";
let inflight: Promise<VoiceAvail> | null = null;
const availListeners = new Set<(v: VoiceAvail) => void>();

function setCachedAvail(v: VoiceAvail) {
  cachedAvail = v;
  for (const fn of availListeners) fn(v);
}

/** Сброс кэша доступности - для тестов, чтобы следующий экран запросил статус заново. */
export function resetOkiVoiceAvailability() {
  cachedAvail = "unknown";
  inflight = null;
}

/** Принудительно показать голосовые кнопки: предпросмотр и тесты. */
export function forceOkiVoiceAvailable(on: boolean) {
  inflight = Promise.resolve(on ? ("on" as VoiceAvail) : ("off" as VoiceAvail));
  setCachedAvail(on ? "on" : "off");
}

/** Один раз спрашиваем сервер, доступен ли голос OKI (без названия сервиса). */
export function useOkiVoiceAvailable(): boolean {
  const [avail, setAvail] = useState<VoiceAvail>(cachedAvail);
  useEffect(() => {
    availListeners.add(setAvail);
    if (!inflight) {
      inflight = getOkiVoiceStatus()
        .then((r) => (r?.available ? "on" : "off") as VoiceAvail)
        .catch(() => "off" as VoiceAvail)
        .then((v) => {
          setCachedAvail(v);
          return v;
        });
    } else {
      void inflight.then(setAvail);
    }
    return () => {
      availListeners.delete(setAvail);
    };
  }, []);
  return avail === "on";
}

/** Голосовой помощник OKI включён (идёт разговор, панель сверху открыта). */
/** Состояние голосового разговора OKI для живого лица (null - разговора нет). */
export function useOkiVoiceCallState(): OkiCallState | null {
  return useSyncExternalStore(
    subscribeOkiVoiceSession,
    () => (getOkiVoiceSession().open ? getOkiVoiceSession().state : null),
    () => null,
  );
}

export function useOkiVoiceSessionOpen(): boolean {
  return useSyncExternalStore(
    subscribeOkiVoiceSession,
    () => getOkiVoiceSession().open,
    () => false,
  );
}

/**
 * Кнопка диктовки в поле ввода: это микрофон помощника, поэтому она видна только при включённом OKI.
 * Если голос OKI на сервере недоступен, включить помощника нельзя - тогда диктовка остаётся как раньше.
 */
export function OkiComposerDictation({
  always,
  ...props
}: ComponentProps<typeof VoiceDictationButton> & {
  /** Показывать микрофон всегда (новое поле ввода чата: микрофон рядом с кнопкой волны, как в референсе). */
  always?: boolean;
}) {
  const available = useOkiVoiceAvailable();
  const open = useOkiVoiceSessionOpen();
  if (!always && available && !open) return null;
  return <VoiceDictationButton {...props} />;
}

function errorText(
  t: ReturnType<typeof useT>["okiVoice"],
  err: "unauthorized" | "limit" | "unavailable" | "empty" | "playback" | "audio" | "subscription",
): string {
  if (err === "subscription") return t.subscription;
  if (err === "limit") return t.limit;
  if (err === "playback") return t.playback;
  if (err === "empty") return t.empty;
  return t.unavailable;
}

export function OkiSpeakButton({
  text,
  className,
  autoPlayToken,
}: {
  text: string;
  className?: string;
  /** Когда токен меняется и включено «Озвучивать», проигрываем новый ответ. */
  autoPlayToken?: string;
}) {
  const t = useT().okiVoice;
  const available = useOkiVoiceAvailable();
  const sessionOpen = useSyncExternalStore(
    subscribeOkiVoiceSession,
    () => getOkiVoiceSession().open,
    () => false,
  );
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const lastAuto = useRef<string>("");

  useEffect(() => {
    if (!available || !sessionOpen || !autoPlayToken || autoPlayToken === lastAuto.current) return;
    if (wasOkiAutoplayHandled(autoPlayToken)) {
      lastAuto.current = autoPlayToken;
      return;
    }
    const forced = takeForceNextOkiAutoplay();
    if (!forced && !readAutoplay()) return;
    lastAuto.current = autoPlayToken;
    void play();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPlayToken, available, sessionOpen, text]);

  if (!available || !text.trim() || !sessionOpen) return null;

  async function play() {
    setErr(null);
    setBusy(true);
    setPlaying(true);
    onOkiSpeechEnded(() => {
      setPlaying(false);
      setBusy(false);
    });
    const res = await speakOkiText(text);
    setBusy(false);
    if (!res.ok) {
      setPlaying(false);
      onOkiSpeechEnded(null);
      setErr(errorText(t, res.error));
    }
  }

  function toggle() {
    void unlockOkiAudio();
    if (playing || busy) {
      stopOkiSpeech();
      setPlaying(false);
      setBusy(false);
      return;
    }
    void play();
  }

  return (
    <div className={cn("relative shrink-0", className)}>
      <button
        type="button"
        data-testid="oki-speak"
        onClick={toggle}
        aria-pressed={playing}
        aria-label={playing || busy ? t.stop : t.speak}
        className={cn(
          "inline-flex size-9 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
          (playing || busy) && "text-foreground",
        )}
      >
        {busy && !playing ? (
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
        ) : playing ? (
          <VolumeX className="size-4" aria-hidden="true" />
        ) : (
          <Volume2 className="size-4" aria-hidden="true" />
        )}
      </button>
      {err && (
        <p className="absolute bottom-full right-0 z-20 mb-1 w-52 rounded-lg border border-border bg-background px-2 py-1.5 text-[12px] leading-snug text-foreground shadow-md">
          {err}
        </p>
      )}
    </div>
  );
}

export function OkiAutoplayToggle({
  className,
  variant = "row",
}: {
  className?: string;
  /** row - подпись с галочкой в настройках; icon - кнопка-динамик в поле ввода. */
  variant?: "row" | "icon";
}) {
  const t = useT().okiVoice;
  const available = useOkiVoiceAvailable();
  const [on, setOn] = useState(false);
  useEffect(() => {
    const sync = () => setOn(readAutoplay());
    sync();
    return subscribeAutoplay(sync);
  }, []);
  const sessionOpen = useSyncExternalStore(
    subscribeOkiVoiceSession,
    () => getOkiVoiceSession().open,
    () => false,
  );
  if (!available) return null;
  if (variant === "icon" && !sessionOpen) return null;

  function toggle() {
    const next = !on;
    void unlockOkiAudio();
    writeAutoplay(next);
    setOn(next);
  }

  if (variant === "icon") {
    return (
      <button
        type="button"
        data-testid="oki-autoplay"
        onClick={toggle}
        aria-pressed={on}
        aria-label={on ? t.autoplayOff : t.autoplayOn}
        title={on ? t.autoplayOff : t.autoplayOn}
        className={cn(COMPOSER_BTN, on && COMPOSER_BTN_ON, className)}
      >
        {on ? (
          <Volume2 className="size-4" aria-hidden="true" />
        ) : (
          <VolumeX className="size-4" aria-hidden="true" />
        )}
      </button>
    );
  }

  return (
    <label
      className={cn(
        "flex min-h-10 min-w-0 cursor-pointer items-center gap-2 text-[13px] text-muted-foreground",
        className,
      )}
    >
      <input
        type="checkbox"
        data-testid="oki-autoplay"
        checked={on}
        onChange={toggle}
        className="size-4 shrink-0 accent-foreground"
      />
      <span className="min-w-0 leading-snug">{t.autoplay}</span>
    </label>
  );
}

export function OkiTalkButton({
  disabled,
  onTranscript,
  className,
  variant = "row",
  source = "chat",
  iconOnly,
}: {
  disabled?: boolean;
  onTranscript: (text: string) => void;
  className?: string;
  /** row - широкая кнопка с подписью; icon - компактная иконка в поле ввода. */
  variant?: "row" | "icon";
  /** icon: только круглая иконка волны без подписи «Включить OKI» (подпись остаётся для экранных дикторов). */
  iconOnly?: boolean;
  /** unpack - сказанное идёт в рабочий чат распаковки; chat - разговор остаётся в панели. */
  source?: OkiVoiceSource;
}) {
  const t = useT().okiVoice;
  const available = useOkiVoiceAvailable();
  const open = useSyncExternalStore(
    subscribeOkiVoiceSession,
    () => getOkiVoiceSession().open,
    () => false,
  );

  if (!available) return null;
  if (open) return null;

  function start() {
    if (disabled) return;
    // Доступ к микрофону спрашиваем прямо в нажатии (жест пользователя), движок панели заберёт поток.
    // Стартовый звук - прямо в нажатии (жест пользователя).
    playOkiStartSfx();
    primeOkiVoiceMic();
    void unlockOkiAudio();
    startOkiVoiceSession(onTranscript, source);
  }

  if (variant === "icon") {
    // Помощник выключен: одна понятная кнопка включения с подписью и подсказкой.
    return (
      <button
        type="button"
        data-testid="oki-talk"
        disabled={disabled}
        onClick={start}
        aria-label={t.enable}
        title={t.enable}
        className={cn(
          COMPOSER_BTN,
          iconOnly
            ? "shrink-0"
            : "w-auto gap-1.5 whitespace-nowrap px-3 text-[13px] font-medium leading-none",
          className,
        )}
      >
        <AudioLines className={cn("shrink-0", iconOnly ? "size-5" : "size-4")} aria-hidden="true" />
        <span className={iconOnly ? "sr-only" : undefined}>{t.enableShort}</span>
      </button>
    );
  }

  return (
    <div className={cn("relative min-w-0", className)}>
      <button
        type="button"
        data-testid="oki-talk"
        disabled={disabled}
        onClick={start}
        aria-label={t.talk}
        className="inline-flex min-h-11 w-full min-w-0 cursor-pointer items-center justify-center gap-2 rounded-full border border-border bg-background px-4 text-[14px] font-medium text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Mic className="size-4 shrink-0" aria-hidden="true" />
        <span className="min-w-0 truncate">{t.talk}</span>
      </button>
    </div>
  );
}
