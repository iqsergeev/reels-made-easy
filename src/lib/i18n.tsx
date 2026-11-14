import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import {
  detectLang,
  persistLang,
  readSavedLang,
  type Lang,
  type LangSource,
} from "./lang-detect";

export type { Lang, LangSource } from "./lang-detect";
export {
  CIS_COUNTRIES,
  LANG_KEY,
  RU_LANGS,
  RU_ZONES,
  countryFromHeaders,
  countryFromRequest,
  detectLang,
  parseAcceptLanguage,
  parseLangCookie,
  persistLang,
  readSavedLang,
  resolveLang,
} from "./lang-detect";

const Ctx = createContext<{ lang: Lang; setLang: (l: Lang) => void }>({
  lang: "en",
  setLang: () => {},
});

export function LangProvider({
  children,
  initialLang,
  initialSource,
}: {
  children: ReactNode;
  initialLang?: Lang;
  initialSource?: LangSource;
}) {
  const [lang, setLangState] = useState<Lang>(initialLang ?? "en");

  useEffect(() => {
    const saved = readSavedLang();
    if (saved) {
      persistLang(saved);
      if (saved !== lang) setLangState(saved);
      return;
    }
    // Часовой пояс — только если сервер не нашёл ни выбора, ни страны, ни языка.
    if (initialSource && initialSource !== "default") return;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
    const next = detectLang({
      languages: navigator.languages ?? [navigator.language],
      timeZone: tz,
    });
    if (next !== lang) setLangState(next);
    // Только при монтировании: дальше язык меняет сам человек.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = (l: Lang) => {
    setLangState(l);
    persistLang(l);
  };

  return <Ctx.Provider value={{ lang, setLang }}>{children}</Ctx.Provider>;
}

export const useLang = () => useContext(Ctx);
