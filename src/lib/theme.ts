import { useCallback, useEffect, useState } from "react";

/**
 * Тема всего сайта (кабинет, чат, воронка, вход, лендинг): чёрно-белая, тёмная или светлая.
 * По умолчанию следует системе (prefers-color-scheme) и переключается вместе с ней на лету.
 * Ручной выбор («Тёмная», «Светлая», «Как в системе») - одна общая настройка в localStorage.
 */
export type Theme = "light" | "dark";
export type ThemeChoice = "system" | Theme;

export const THEME_KEY = "reels-theme";
/** Событие в той же вкладке: все переключатели темы узнают о новом выборе сразу. */
export const THEME_EVENT = "reels-theme-change";
export const DARK_QUERY = "(prefers-color-scheme: dark)";
export const DEFAULT_THEME_CHOICE: ThemeChoice = "system";
/** Что сервер кладёт в HTML до скрипта: скрипт в <head> сразу ставит настоящую тему. */
export const DEFAULT_THEME: Theme = "light";
export const THEME_CHOICES: readonly ThemeChoice[] = ["dark", "light", "system"];

export function parseThemeChoice(raw: string | null | undefined): ThemeChoice {
  return raw === "dark" || raw === "light" ? raw : "system";
}

/** Сохранённый выбор + системная тема → итоговая тема. */
export function resolveTheme(saved: string | null | undefined, systemDark = false): Theme {
  const choice = parseThemeChoice(saved);
  if (choice === "system") return systemDark ? "dark" : "light";
  return choice;
}

/** Скрипт в <head> до первой отрисовки: без вспышки чужой темы. */
export const THEME_INIT_SCRIPT = `try{var s=localStorage.getItem(${JSON.stringify(THEME_KEY)});var d=s==="dark"||(s!=="light"&&window.matchMedia&&window.matchMedia(${JSON.stringify(DARK_QUERY)}).matches);document.documentElement.dataset.theme=d?"dark":"light"}catch(e){}`;

function readChoice(): ThemeChoice {
  try {
    return parseThemeChoice(window.localStorage.getItem(THEME_KEY));
  } catch {
    return "system";
  }
}

function systemQuery(): MediaQueryList | null {
  try {
    return typeof window.matchMedia === "function" ? window.matchMedia(DARK_QUERY) : null;
  } catch {
    return null;
  }
}

/** Сохранить выбор и сразу применить его. */
export function saveThemeChoice(choice: ThemeChoice) {
  try {
    if (choice === "system") window.localStorage.removeItem(THEME_KEY);
    else window.localStorage.setItem(THEME_KEY, choice);
  } catch {
    // приватный режим: выбор живёт до перезагрузки
  }
  window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: choice }));
}

/**
 * Выбор и итоговая тема. Ставит data-theme на <html>, слушает смену системной темы,
 * выбор из других вкладок и из других переключателей на этой странице.
 */
export function useSiteTheme(): {
  choice: ThemeChoice;
  theme: Theme;
  setChoice: (c: ThemeChoice) => void;
} {
  const [choice, setChoiceState] = useState<ThemeChoice>(DEFAULT_THEME_CHOICE);
  const [systemDark, setSystemDark] = useState(false);
  // Пока экземпляр не прочитал реальный выбор, он не вправе трогать <html>: иначе первый
  // кадр с «системной/светлой» темой по умолчанию перебивает тёмную, а если компонент успел
  // размонтироваться, светлая тема так и оставалась на странице.
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setChoiceState(readChoice());
    setReady(true);
    const mql = systemQuery();
    setSystemDark(Boolean(mql?.matches));
    const onMedia = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    if (mql) {
      if (typeof mql.addEventListener === "function") mql.addEventListener("change", onMedia);
      else mql.addListener?.(onMedia);
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key === THEME_KEY || e.key === null) setChoiceState(parseThemeChoice(e.newValue));
    };
    const onLocal = (e: Event) => {
      setChoiceState(parseThemeChoice((e as CustomEvent<string>).detail));
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener(THEME_EVENT, onLocal);
    return () => {
      if (mql) {
        if (typeof mql.removeEventListener === "function") mql.removeEventListener("change", onMedia);
        else mql.removeListener?.(onMedia);
      }
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(THEME_EVENT, onLocal);
    };
  }, []);

  const theme: Theme = choice === "system" ? (systemDark ? "dark" : "light") : choice;

  useEffect(() => {
    if (!ready) return;
    document.documentElement.dataset["theme"] = theme;
  }, [theme, ready]);

  const setChoice = useCallback((c: ThemeChoice) => {
    setChoiceState(c);
    saveThemeChoice(c);
  }, []);

  return { choice, theme, setChoice };
}
