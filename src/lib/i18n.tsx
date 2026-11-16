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
  LANG_KEY,
  RU_LANGS,
  detectLang,
  parseAcceptLanguage,
  parseLangCookie,
  persistLang,
  preferredSupportedLang,
  readSavedLang,
  resolveLang,
} from "./lang-detect";

const Ctx = createContext<{ lang: Lang; setLang: (l: Lang) => void }>({
  lang: "ru",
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
  const [lang, setLangState] = useState<Lang>(initialLang ?? "ru");

  useEffect(() => {
    const saved = readSavedLang();
    if (saved) {
      persistLang(saved);
      if (saved !== lang) setLangState(saved);
      return;
    }
    // Язык системы на клиенте — только если сервер не нашёл ни выбора, ни Accept-Language.
    if (initialSource && initialSource !== "default") return;
    const next = detectLang({
      languages: navigator.languages ?? [navigator.language],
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
