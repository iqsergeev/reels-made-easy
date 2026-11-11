import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Lang = "ru" | "en";
const KEY = "reels-lang";
const RU_LANGS = ["ru", "uk", "be", "kk", "uz", "ky", "tg", "hy", "az"];
const RU_ZONES = [
  "Europe/Moscow",
  "Europe/Kaliningrad",
  "Europe/Samara",
  "Europe/Volgograd",
  "Europe/Kirov",
  "Europe/Astrakhan",
  "Europe/Saratov",
  "Europe/Ulyanovsk",
  "Europe/Minsk",
  "Asia/Yekaterinburg",
  "Asia/Omsk",
  "Asia/Novosibirsk",
  "Asia/Krasnoyarsk",
  "Asia/Irkutsk",
  "Asia/Yakutsk",
  "Asia/Vladivostok",
  "Asia/Magadan",
  "Asia/Kamchatka",
  "Asia/Almaty",
  "Asia/Tashkent",
  "Asia/Bishkek",
];

/** Picks the visitor's language: saved choice, then browser language, then time zone. */
export function detectLang(
  saved: string | null,
  languages: readonly string[],
  timeZone: string,
): Lang {
  if (saved === "ru" || saved === "en") return saved;
  const first = (languages[0] ?? "").toLowerCase().split("-")[0] ?? "";
  if (RU_LANGS.includes(first)) return "ru";
  if (first) return RU_ZONES.includes(timeZone) ? "ru" : "en";
  return RU_ZONES.includes(timeZone) ? "ru" : "en";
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
