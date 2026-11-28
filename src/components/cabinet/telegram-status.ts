/**
 * Статус Telegram в кабинете - один на все места (полоска в чате, значок в меню, поп-ап).
 * Обновляется при возврате на вкладку (после «Запустить» в боте) и опросом, пока ждём привязку.
 */
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import {
  createTelegramLink,
  getTelegramStatus,
  unlinkTelegram,
  type TelegramStatus,
} from "@/lib/telegram.functions";

let current: TelegramStatus | null = null;
let inflight: Promise<TelegramStatus | null> | null = null;
let lastAt = 0;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

export function setTelegramStatus(next: TelegramStatus | null) {
  current = next;
  emit();
}

export function refreshTelegramStatus(): Promise<TelegramStatus | null> {
  if (inflight) return inflight;
  inflight = getTelegramStatus()
    .then((s) => {
      lastAt = Date.now();
      setTelegramStatus(s);
      return s;
    })
    .catch(() => current)
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

const FOCUS_GAP_MS = 4000;
export const TELEGRAM_POLL_MS = 3000;
const POLL_MAX_MS = 3 * 60 * 1000;

/** Текущий статус; первый вызов на странице подгружает его, фокус вкладки - обновляет. */
export function useTelegramStatus(): TelegramStatus | null {
  const status = useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
  useEffect(() => {
    if (!current && !inflight) void refreshTelegramStatus();
    const onFocus = () => {
      if (document.visibilityState === "visible" && Date.now() - lastAt > FOCUS_GAP_MS) {
        void refreshTelegramStatus();
      }
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, []);
  return status;
}

/** Опрос статуса, пока active (открыт поп-ап или ждём «Запустить» в боте). */
export function useTelegramPolling(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const until = Date.now() + POLL_MAX_MS;
    const id = window.setInterval(() => {
      if (Date.now() > until) return window.clearInterval(id);
      void refreshTelegramStatus();
    }, TELEGRAM_POLL_MS);
    return () => window.clearInterval(id);
  }, [active]);
}

/** Подключение по одноразовой ссылке и отключение - общий поток для полоски и поп-апа. */
export function useTelegramActions(errorText: string) {
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const status = useTelegramStatus();
  const linked = Boolean(status?.available && status.linked);

  useTelegramPolling(Boolean(link) && !linked);
  useEffect(() => {
    if (linked) setLink(null);
  }, [linked]);

  const connect = useCallback(async () => {
    setBusy(true);
    setError(null);
    // Окно открываем сразу по нажатию, иначе Safari его заблокирует.
    const win = window.open("", "_blank");
    try {
      const res = await createTelegramLink();
      if (!res.ok) {
        win?.close();
        setError(res.error);
        return;
      }
      setLink(res.url);
      if (win) win.location.href = res.url;
    } catch {
      win?.close();
      setError(errorText);
    } finally {
      setBusy(false);
    }
  }, [errorText]);

  const disconnect = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await unlinkTelegram();
      if (!res.ok) setError(errorText);
      await refreshTelegramStatus();
      return res.ok;
    } catch {
      setError(errorText);
      return false;
    } finally {
      setBusy(false);
    }
  }, [errorText]);

  return { status, linked, busy, link, error, connect, disconnect };
}

/**
 * Полоску «Подключить Telegram» показываем не с первого входа, а после первого ответа о себе
 * (или когда распаковка уже пройдена). Чат сообщает об этом сюда - полоска появляется без перезагрузки.
 */
let chatAnswered = false;
const answeredListeners = new Set<() => void>();

export function chatHasAnswer(
  state: {
    answers?: Record<string, unknown> | null;
    completedAt?: string | null;
    results?: unknown;
  } | null,
): boolean {
  if (!state) return false;
  if (state.completedAt || state.results) return true;
  return Object.values(state.answers ?? {}).some(
    (v) => typeof v === "string" && v.trim().length > 0,
  );
}

export function setChatAnswered(next: boolean) {
  if (chatAnswered === next) return;
  chatAnswered = next;
  for (const l of answeredListeners) l();
}

export function useChatAnswered(): boolean {
  return useSyncExternalStore(
    (l) => {
      answeredListeners.add(l);
      return () => answeredListeners.delete(l);
    },
    () => chatAnswered,
    () => false,
  );
}
