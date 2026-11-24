import { useCallback, useEffect, useState } from "react";

/**
 * Тема онбординг-чата. Своя, отдельно от темы кабинета: чёрно-белая, в стиле мессенджера.
 * По умолчанию следует системе (prefers-color-scheme) и переключается вместе с ней на лету.
 * Ручной выбор («Тёмная», «Светлая», «Как в системе») храним в localStorage.
 */
export type OnbThemeChoice = "system" | "dark" | "light";
export type OnbTheme = "dark" | "light";

export const ONB_THEME_KEY = "reels-onb-theme";
export const ONB_THEME_CHOICES: readonly OnbThemeChoice[] = ["dark", "light", "system"];
export const DARK_QUERY = "(prefers-color-scheme: dark)";

export function parseOnbThemeChoice(raw: string | null | undefined): OnbThemeChoice {
  return raw === "dark" || raw === "light" ? raw : "system";
}

export function resolveOnbTheme(choice: OnbThemeChoice, systemDark: boolean): OnbTheme {
  if (choice === "system") return systemDark ? "dark" : "light";
  return choice;
}

function readChoice(): OnbThemeChoice {
  try {
    return parseOnbThemeChoice(window.localStorage.getItem(ONB_THEME_KEY));
  } catch {
    return "system";
  }
}

function systemPrefersDark(): boolean {
  try {
    return typeof window.matchMedia === "function" && window.matchMedia(DARK_QUERY).matches;
  } catch {
    return false;
  }
}

/** Выбор и итоговая тема чата. Слушает смену системной темы и выбор из другой вкладки. */
export function useOnbTheme(): {
  choice: OnbThemeChoice;
  theme: OnbTheme;
  setChoice: (c: OnbThemeChoice) => void;
} {
  const [choice, setChoiceState] = useState<OnbThemeChoice>("system");
  const [systemDark, setSystemDark] = useState(false);

  useEffect(() => {
    setChoiceState(readChoice());
    setSystemDark(systemPrefersDark());
    let mql: MediaQueryList | null = null;
    try {
      mql = typeof window.matchMedia === "function" ? window.matchMedia(DARK_QUERY) : null;
    } catch {
      mql = null;
    }
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    if (mql) {
      if (typeof mql.addEventListener === "function") mql.addEventListener("change", onChange);
      else mql.addListener?.(onChange);
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key === ONB_THEME_KEY) setChoiceState(parseOnbThemeChoice(e.newValue));
    };
    window.addEventListener("storage", onStorage);
    return () => {
      if (mql) {
        if (typeof mql.removeEventListener === "function") mql.removeEventListener("change", onChange);
        else mql.removeListener?.(onChange);
      }
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const setChoice = useCallback((c: OnbThemeChoice) => {
    setChoiceState(c);
    try {
      if (c === "system") window.localStorage.removeItem(ONB_THEME_KEY);
      else window.localStorage.setItem(ONB_THEME_KEY, c);
    } catch {
      // приватный режим: выбор живёт до перезагрузки
    }
  }, []);

  return { choice, theme: resolveOnbTheme(choice, systemDark), setChoice };
}
