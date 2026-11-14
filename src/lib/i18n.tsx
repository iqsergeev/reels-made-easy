import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Lang = "ru" | "en";
const KEY = "reels-lang";

/**
 * Picks the visitor's language. A saved choice (landing toggle or cabinet
 * settings) always wins. With no saved choice the default is Russian: the
 * landing SSR, /login and /register are already Russian, and the cabinet
 * must not flip to English just because the browser UI is en-US.
 * English stays available as an explicit option.
 */
export function detectLang(
  saved: string | null,
  _languages: readonly string[] = [],
  _timeZone = "",
): Lang {
  if (saved === "ru" || saved === "en") return saved;
  return "ru";
}

const Ctx = createContext<{ lang: Lang; setLang: (l: Lang) => void }>({
  lang: "ru",
  setLang: () => {},
});

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>("ru");
  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(KEY);
    } catch {
      /* ignore */
    }
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
    setLangState(detectLang(saved, navigator.languages ?? [navigator.language], tz));
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const setLang = (l: Lang) => {
    setLangState(l);
    try {
      localStorage.setItem(KEY, l);
    } catch {
      /* ignore */
    }
  };
  return <Ctx.Provider value={{ lang, setLang }}>{children}</Ctx.Provider>;
}

export const useLang = () => useContext(Ctx);
