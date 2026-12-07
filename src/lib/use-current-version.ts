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

export function useCurrentVersion(): string | null {
  const [version, setVersion] = useState<string | null>(cached);
  useEffect(() => {
    if (version) return;
    let alive = true;
    void loadCurrentVersion()
      .then((v) => {
        if (alive) setVersion(v);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [version]);
  return version;
}
