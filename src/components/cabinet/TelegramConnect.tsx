import { useCallback, useEffect, useRef, useState } from "react";
import { Send } from "lucide-react";
import { useT } from "@/lib/cabinet-i18n";
import {
  createTelegramLink,
  getTelegramStatus,
  unlinkTelegram,
  type TelegramStatus,
} from "@/lib/telegram.functions";

const POLL_MS = 3000;
const POLL_MAX_MS = 3 * 60 * 1000;

/**
 * «Подключить Telegram» во вкладке «Чат». Пока на сервере нет токена бота - ничего не рисуем.
 * После привязки - «Telegram подключён» и «Отключить».
 */
export function TelegramConnect({ className }: { className?: string }) {
  const T = useT().telegram;
  const [status, setStatus] = useState<TelegramStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pollUntil = useRef(0);

  const load = useCallback(async () => {
    try {
      const s = await getTelegramStatus();
      setStatus(s);
      return s;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Ждём, пока человек нажмёт «Запустить» в боте.
  useEffect(() => {
    if (!link) return;
    const id = window.setInterval(() => {
      if (Date.now() > pollUntil.current) return window.clearInterval(id);
      void load().then((s) => {
        if (s?.available && s.linked) {
          setLink(null);
          window.clearInterval(id);
        }
      });
    }, POLL_MS);
    return () => window.clearInterval(id);
  }, [link, load]);

  if (!status?.available) return null;

  const connect = async () => {
    setBusy(true);
    setError(null);
    // Окно открываем сразу по нажатию, иначе Safari его заблокирует.
    const win = typeof window !== "undefined" ? window.open("", "_blank") : null;
    try {
      const res = await createTelegramLink();
      if (!res.ok) {
        win?.close();
        setError(res.error);
        return;
      }
      pollUntil.current = Date.now() + POLL_MAX_MS;
      setLink(res.url);
      if (win) win.location.href = res.url;
    } catch {
      win?.close();
      setError(T.error);
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await unlinkTelegram();
      if (!res.ok) setError(T.error);
      await load();
    } catch {
      setError(T.error);
    } finally {
      setBusy(false);
    }
  };

  const btn =
    "inline-flex h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-[14px] font-medium text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50";

  return (
    <div
      data-testid="telegram-connect"
      className={`min-w-0 rounded-2xl border border-border bg-card px-4 py-3 text-[14px] leading-snug ${className ?? ""}`}
    >
      {status.linked ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex min-w-0 items-center gap-2 font-medium">
            <Send className="size-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 break-words">
              {T.connected}
              {status.username ? ` · @${status.username}` : ""}
            </span>
          </span>
          <button type="button" className={btn} disabled={busy} onClick={() => void disconnect()}>
            {T.disconnect}
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-muted-foreground">{T.lead}</p>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={btn} disabled={busy} onClick={() => void connect()}>
              <Send className="size-4" aria-hidden="true" />
              {busy ? T.opening : T.connect}
            </button>
            {link && (
              <a className={btn} href={link} target="_blank" rel="noopener noreferrer">
                {T.openLink}
              </a>
            )}
          </div>
          {link && <p className="text-[13px] text-muted-foreground">{T.linkHint}</p>}
        </div>
      )}
      {status.linked && status.blocked && (
        <p className="mt-2 text-[13px] text-muted-foreground">{T.blocked}</p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-[13px] text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
