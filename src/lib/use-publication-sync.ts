import { useEffect, useRef } from "react";
import { CLIENT_SYNC_MIN_MS, CLIENT_SYNC_REPEAT_MS, shouldSyncPublications } from "./publication-sync-throttle";

const STORAGE_KEY = "xreels.pubSyncAt";

function readLast(): number | null {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    return raw ? Number(raw) : null;
  } catch {
    return null;
  }
}

function writeLast(at: number) {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, String(at));
  } catch {
    // Без хранилища просто сверяем чаще по таймеру - сервер всё равно ограничивает частоту.
  }
}

/**
 * Фоновая сверка статусов публикаций: после загрузки кабинета и дальше раз в пару минут, пока есть ожидающие посты
 * и вкладка открыта. Загрузку кабинета она не задерживает; поменялся статус - вызываем onChanged.
 */
export function usePublicationSync(opts: {
  enabled: boolean;
  hasPending: boolean;
  sync: () => Promise<{ changed: boolean }>;
  onChanged: () => void;
}) {
  const { enabled, hasPending, sync, onChanged } = opts;
  const syncRef = useRef(sync);
  const changedRef = useRef(onChanged);
  syncRef.current = sync;
  changedRef.current = onChanged;

  useEffect(() => {
    if (!enabled || !hasPending) return;
    let alive = true;
    let running = false;
    const run = async (minMs: number) => {
      if (running || document.visibilityState === "hidden") return;
      if (!shouldSyncPublications(readLast(), Date.now(), minMs)) return;
      running = true;
      writeLast(Date.now());
      try {
        const res = await syncRef.current();
        if (alive && res.changed) changedRef.current();
      } catch {
        // Сбой сверки не должен мешать кабинету: статусы останутся из базы.
      } finally {
        running = false;
      }
    };
    void run(CLIENT_SYNC_MIN_MS);
    const id = window.setInterval(() => void run(CLIENT_SYNC_MIN_MS), CLIENT_SYNC_REPEAT_MS);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [enabled, hasPending]);
}
