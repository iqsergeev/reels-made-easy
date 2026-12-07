import { useEffect, useState } from "react";

/**
 * Номер текущей версии для меню профиля. Весь список изменений (changelog.ts) весит около 100 КБ,
 * поэтому в первый чанк кабинета он не входит: грузим его отдельно и показываем номер, как только он пришёл.
 */
let cached: string | null = null;
let pending: Promise<string> | null = null;

export function loadCurrentVersion(): Promise<string> {
  if (cached) return Promise.resolve(cached);
  pending ??= import("./changelog").then((m) => {
    cached = m.CURRENT_VERSION.version;
    return cached;
  });
  return pending;
}

/** Номер версии и «загрузить сейчас» (при открытии меню, не дожидаясь простоя браузера). */
export function useCurrentVersion(): [string | null, () => void] {
  const [version, setVersion] = useState<string | null>(cached);
  useEffect(() => {
    if (version) return;
    let alive = true;
    const run = () =>
      void loadCurrentVersion()
        .then((v) => {
          if (alive) setVersion(v);
        })
        .catch(() => undefined);
    // Не мешаем первому показу кабинета: номер версии нужен только в открытом меню.
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(run, { timeout: 5000 });
      return () => {
        alive = false;
        w.cancelIdleCallback?.(id);
      };
    }
    const id = window.setTimeout(run, 2500);
    return () => {
      alive = false;
      window.clearTimeout(id);
    };
  }, [version]);
  const loadNow = () => {
    if (version) return;
    void loadCurrentVersion()
      .then(setVersion)
      .catch(() => undefined);
  };
  return [version, loadNow];
}
