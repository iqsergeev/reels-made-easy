import type { Lang } from "./lang-detect";
import { LANDING_SLIDER_SHOTS, landingSliderSrc } from "./landing-slider";
import { YOUTUBE_CUTS_ENABLED } from "@/lib/features";

export const SITE_ORIGIN = "https://xreels.one";

export const HOME_OG_IMAGE = `${SITE_ORIGIN}/og-share.png`;

type PageId = "home" | "login" | "register" | "oferta" | "privacy" | "forgot-password" | "reset-password";

export const PAGE_PATH: Record<PageId, string> = {
  home: "/",
  login: "/login",
  register: "/register",
  oferta: "/oferta",
  privacy: "/privacy",
  "forgot-password": "/forgot-password",
  "reset-password": "/reset-password",
};

/** Служебные пути, которые не должны попадать в индекс. */
const NOINDEX_PREFIXES = [
  "/cabinet",
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
  "/presentation",
  "/api",
] as const;

export function siteUrl(path = "/"): string {
  if (!path || path === "/") return `${SITE_ORIGIN}/`;
  return `${SITE_ORIGIN}${path.startsWith("/") ? path : `/${path}`}`;
}

export function normalizePathname(pathname: string): string {
  if (!pathname) return "/";
  const p = pathname.replace(/\/+$/, "");
  return p.length ? p : "/";
}

export function isNoIndexPath(pathname: string): boolean {
  const p = normalizePathname(pathname);
  return NOINDEX_PREFIXES.some((prefix) => p === prefix || p.startsWith(`${prefix}/`));
}

/**
 * Для путей, у которых маршрутный head не попадает в HTML (кабинет с ssr: false),
 * noindex нужно ставить уже в корневом документе.
 */
export function needsShellNoIndex(pathname: string): boolean {
  const p = normalizePathname(pathname);
  return p === "/cabinet" || p.startsWith("/cabinet/") || p === "/api" || p.startsWith("/api/");
}

const META: Record<
  Lang,
  Record<PageId, { title: string; description: string; ogTitle: string }>
> = {
  ru: {
    home: {
      title: "xReels (X Reels) на проводе - беру на себя всё, что не хочется делать руками",
      description:
        "xReels (X Reels, икс рилс) сам разбирает твои видео, пишет хуки и собирает готовые Reels. Снимать и монтировать не нужно.",
      ogTitle: "xReels (X Reels) на проводе - беру на себя всё, что не хочется делать руками",
    },
    login: {
      title: "Вход - xReels",
      description: "Войди в личный кабинет xReels.",
      ogTitle: "Вход - xReels",
    },
    register: {
      title: "Регистрация - xReels",
      description: "Создай аккаунт xReels - первые ролики бесплатно.",
      ogTitle: "Регистрация - xReels",
    },
    oferta: {
      title: "Публичная оферта - xReels",
      description: "Условия оказания услуг сервиса xReels.",
      ogTitle: "Публичная оферта - xReels",
    },
    privacy: {
      title: "Политика конфиденциальности - xReels",
      description: "Какие данные собирает сервис xReels и как они используются.",
      ogTitle: "Политика конфиденциальности - xReels",
    },
    "forgot-password": {
      title: "Восстановление пароля - xReels",
      description: "Восстанови доступ к кабинету xReels.",
      ogTitle: "Восстановление пароля - xReels",
    },
    "reset-password": {
      title: "Новый пароль - xReels",
      description: "Задай новый пароль для кабинета xReels.",
      ogTitle: "Новый пароль - xReels",
    },
  },
  en: {
    home: {
      title: "xReels (X Reels) on the line - I take on everything you don't want to do by hand",
      description:
        "xReels (X Reels) sorts your videos, writes hooks and assembles ready Reels. No filming or editing needed.",
      ogTitle: "xReels (X Reels) on the line - I take on everything you don't want to do by hand",
    },
    login: {
      title: "Sign in - xReels",
      description: "Sign in to your xReels dashboard.",
      ogTitle: "Sign in - xReels",
    },
    register: {
      title: "Create an account - xReels",
      description: "Create an xReels account - your first Reels are free.",
      ogTitle: "Create an account - xReels",
    },
    oferta: {
      title: "Terms of service - xReels",
      description: "Terms of service for the xReels product.",
      ogTitle: "Terms of service - xReels",
    },
    privacy: {
      title: "Privacy policy - xReels",
      description: "What data xReels collects and how it is used.",
      ogTitle: "Privacy policy - xReels",
    },
    "forgot-password": {
      title: "Reset your password - xReels",
      description: "Restore access to your xReels dashboard.",
      ogTitle: "Reset your password - xReels",
    },
    "reset-password": {
      title: "New password - xReels",
      description: "Set a new password for your xReels dashboard.",
      ogTitle: "New password - xReels",
    },
  },
};

const HOME_OG_DESCRIPTION: Record<Lang, string> = {
  ru: "xReels (X Reels, икс рилс) собирает Reels с хуками из твоих подложек. Автопилот публикует в Instagram и TikTok.",
  en: "xReels (X Reels) builds Reels with hooks from your clips. Autopilot posts to Instagram and TikTok.",
};

/** Описание с нарезкой - оставляем, чтобы можно было вернуть флаг. */
const HOME_OG_DESCRIPTION_WITH_CUTS: Record<Lang, string> = {
  ru: "xReels (X Reels) собирает Reels с хуками из твоих подложек. Автопилот публикует в Instagram и TikTok, есть охватные ролики и нарезка с YouTube.",
  en: "xReels (X Reels) builds Reels with hooks from your clips. Autopilot posts to Instagram and TikTok, plus reach reels and YouTube cuts.",
};

export function homeOgDescription(lang: Lang): string {
  return (YOUTUBE_CUTS_ENABLED ? HOME_OG_DESCRIPTION_WITH_CUTS : HOME_OG_DESCRIPTION)[lang];
}

/** Реальные возможности для разметки SoftwareApplication (без нарезки YouTube, пока она скрыта). */
const HOME_FEATURES: Record<Lang, string[]> = {
  ru: [
    "Ролики из видео в галерее, без съёмки и монтажа",
    "Хуки под нишу по механикам роликов-миллионников",
    "Сортировка подложек: дубли, тёмные и размытые кадры убираются",
    "Текст в безопасной зоне, не перекрывает лицо",
    "Автопубликация по календарю в Instagram, TikTok и Facebook",
    "Пробные Reels с переносом в ленту",
    "Статистика просмотров и комментариев",
  ],
  en: [
    "Reels from videos in your camera roll, no filming or editing",
    "Hooks for your niche based on viral reels mechanics",
    "Clip sorting: duplicates, dark and blurry clips removed",
    "Text in the safe zone, away from faces",
    "Scheduled autoposting to Instagram, TikTok and Facebook",
    "Trial reels that move to your grid",
    "Views and comments statistics",
  ],
};

const HOME_OFFER: Record<Lang, string> = {
  ru: "Первые три ролика бесплатно, дальше подписка в месяц",
  en: "First three reels free, then a monthly subscription",
};

export function homeJsonLd(lang: Lang) {
  const description = META[lang].home.description;
  const inLanguage = lang === "en" ? "en" : "ru";
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${SITE_ORIGIN}/#organization`,
        name: "xReels",
        alternateName: ["X Reels", "икс рилс"],
        url: SITE_ORIGIN,
        logo: `${SITE_ORIGIN}/favicon-512.png`,
      },
      {
        "@type": "WebSite",
        "@id": `${SITE_ORIGIN}/#website`,
        name: "xReels",
        alternateName: ["X Reels", "икс рилс"],
        url: SITE_ORIGIN,
        inLanguage,
        publisher: { "@id": `${SITE_ORIGIN}/#organization` },
      },
      {
        "@type": "SoftwareApplication",
        "@id": `${SITE_ORIGIN}/#app`,
        name: "xReels",
        alternateName: ["X Reels", "икс рилс"],
        url: SITE_ORIGIN,
        applicationCategory: "MultimediaApplication",
        operatingSystem: "Web",
        description,
        inLanguage,
        featureList: HOME_FEATURES[lang],
        offers: {
          "@type": "Offer",
          price: "1590",
          priceCurrency: "RUB",
          description: HOME_OFFER[lang],
        },
        publisher: { "@id": `${SITE_ORIGIN}/#organization` },
      },
    ],
  };
}

export function homeJsonLdScript(lang: Lang): string {
  return JSON.stringify(homeJsonLd(lang)).replace(/</g, "\\u003c");
}

export function langFromHeadMatches(matches: ReadonlyArray<{ loaderData?: unknown }>): Lang {
  for (const match of matches) {
    const data = match.loaderData;
    if (data && typeof data === "object" && "lang" in data) {
      const lang = (data as { lang?: unknown }).lang;
      if (lang === "ru" || lang === "en") return lang;
    }
  }
  return "en";
}

export function pageHead(
  page: PageId,
  lang: Lang,
  extra?: { ogImage?: string; noIndex?: boolean; path?: string },
) {
  const meta = META[lang][page];
  const ogDescription = page === "home" ? homeOgDescription(lang) : meta.description;
  const path = extra?.path ?? PAGE_PATH[page];
  const canonical = siteUrl(path);
  const ogImage = extra?.ogImage ?? HOME_OG_IMAGE;
  const ogLocale = lang === "en" ? "en_US" : "ru_RU";
  const tags: Array<Record<string, string>> = [
    { title: meta.title },
    { name: "description", content: meta.description },
    ...(page === "home" ? [{ name: "keywords", content: "xReels, X Reels, икс рилс" }] : []),
    { property: "og:title", content: meta.ogTitle },
    { property: "og:description", content: ogDescription },
    { property: "og:site_name", content: "xReels" },
    { property: "og:type", content: "website" },
    { property: "og:url", content: canonical },
    { property: "og:locale", content: ogLocale },
    { name: "twitter:card", content: page === "home" ? "summary_large_image" : "summary" },
    { name: "twitter:title", content: meta.ogTitle },
    { name: "twitter:description", content: ogDescription },
    { property: "og:image", content: ogImage },
    { property: "og:image:width", content: "1200" },
    { property: "og:image:height", content: "630" },
    { property: "og:image:type", content: "image/png" },
    { name: "twitter:image", content: ogImage },
  ];
  if (extra?.noIndex) tags.push({ name: "robots", content: "noindex" });
  const links: Array<Record<string, string>> = [{ rel: "canonical", href: canonical }];
  // Картинки слайдера на главной: первая с высоким приоритетом, остальные тоже в preload,
  // чтобы смена вкладки не ждала загрузки.
  // Первую картинку браузер и так предзагружает из-за fetchPriority="high" на <img>.
  if (page === "home") {
    links.push(
      ...LANDING_SLIDER_SHOTS.slice(1).map((name) => ({
        rel: "preload",
        as: "image",
        href: landingSliderSrc(name),
        type: "image/webp",
      })),
    );
  }
  return { meta: tags, links };
}
