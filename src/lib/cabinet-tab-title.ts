import type { Screen } from "./cabinet-content";

type TitleDict = {
  meta: { title: string };
  nav: {
    reels: string;
    library: string;
    calendar: string;
    chat: string;
    direction: string;
    keywords: string;
    socials: string;
    stats: string;
    modules: string;
    settings: string;
    subscription: string;
    invite: string;
    agent: string;
    trends: string;
    analysis?: string;
  };
  myContent?: { production: string };
  unpack: { title: string };
  memes: { title: string };
};

export function cabinetSectionLabel(
  t: TitleDict,
  screen: Screen,
  libraryTab?: string,
): string | null {
  switch (screen) {
    case "start":
    case "hooks":
    case "queued":
    case "magic":
    case "done":
      // «Контент-завод» - отдельный пункт меню.
      return t.myContent?.production ?? t.nav.library;
    case "trends":
      return t.nav.trends;
    case "calendar":
      return libraryTab === "calendar" ? t.nav.calendar : t.nav.library;
    case "chat":
    case "onboard":
      return t.nav.chat;
    case "niche":
      return t.unpack.title;
    case "keywords":
      return t.nav.keywords;
    case "socials":
      return t.nav.subscription;
    case "zernio":
      return "Zernio";
    case "stats":
      return t.nav.stats;
    case "analysis":
      return t.nav.analysis ?? "Разбор аккаунта";
    case "modules":
      return t.nav.modules;
    case "settings":
      return t.nav.settings;
    case "subscription":
      return t.nav.subscription;
    case "referral":
      return t.nav.invite;
    case "unpack":
      return t.unpack.title;
    case "agent":
      return t.nav.agent;
    case "memes":
      return t.memes.title;
    default:
      return null;
  }
}

/** Заголовок вкладки кабинета: «Цех - xReels», «Мой контент - xReels». */
export function cabinetDocumentTitle(
  t: TitleDict,
  screen: Screen,
  libraryTab?: string,
): string {
  const section = cabinetSectionLabel(t, screen, libraryTab);
  return section ? `${section} - xReels` : t.meta.title;
}
