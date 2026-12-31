import type { Lang } from "./lang-detect";
import { YOUTUBE_CUTS_ENABLED } from "@/lib/features";

export const SITE_ORIGIN = "https://xreels.one";

export const HOME_OG_IMAGE = `${SITE_ORIGIN}/og-share.png`;

type PageId =
  | "home"
  | "login"
  | "register"
  | "oferta"
  | "privacy"
  | "credits-pricing"
  | "forgot-password"
  | "reset-password";

export const PAGE_PATH: Record<PageId, string> = {
  home: "/",
  login: "/login",
  register: "/register",
  oferta: "/oferta",
  privacy: "/privacy",
  "credits-pricing": "/credits-pricing",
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
  "/oauth",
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
      title: "xReels | Собери Reels из видео на телефоне",
      description:
        "OKI предложит хук и сценарий. Поправь текст, собери ролик и добавь его в медиаплан. Всё в одном окне xReels.",
      ogTitle: "xReels | Собери Reels из видео на телефоне",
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
    "credits-pricing": {
      title: "Прайс моделей в кредитах - xReels",
      description:
        "Актуальная стоимость моделей xReels в кредитах на текущий день: видео, изображения, аватары и ответы OKI.",
      ogTitle: "Прайс моделей в кредитах - xReels",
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
      title: "xReels | Turn the videos on your phone into Reels",
      description:
        "OKI suggests a hook and a script. Edit the text, build a Reel and add it to your calendar, all in one place.",
      ogTitle: "xReels | Turn the videos on your phone into Reels",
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
    "credits-pricing": {
      title: "Model pricing in credits - xReels",
      description:
        "Up-to-date daily xReels model prices in credits: video, images, avatars and OKI replies.",
      ogTitle: "Model pricing in credits - xReels",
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
  ru: "Собери Reels из видео на телефоне. OKI предложит хук, сценарий и описание, а ты выберешь, что оставить.",
  en: "Turn a phone clip into a Reel. OKI suggests a hook, script and caption. You choose what to keep.",
};

/** Описание с нарезкой - оставляем, чтобы можно было вернуть флаг. */
const HOME_OG_DESCRIPTION_WITH_CUTS: Record<Lang, string> = {
  ru: "xReels собирает Reels с хуками из твоих подложек. Автопилот публикует в Instagram и TikTok, есть охватные ролики и нарезка с YouTube.",
  en: "xReels builds Reels with hooks from your clips. Autopilot posts to Instagram and TikTok, plus reach reels and YouTube cuts.",
};

export function homeOgDescription(lang: Lang): string {
  return (YOUTUBE_CUTS_ENABLED ? HOME_OG_DESCRIPTION_WITH_CUTS : HOME_OG_DESCRIPTION)[lang];
}

/** Реальные возможности для разметки SoftwareApplication (без нарезки YouTube, пока она скрыта). */
const HOME_FEATURES: Record<Lang, string[]> = {
  ru: [
    "OKI - личный ассистент во всех разделах кабинета",
    "Ролики из видео в галерее, без съёмки и монтажа",
    "Хуки под нишу по механикам роликов-миллионников",
    "Сортировка подложек: дубли, тёмные и размытые кадры убираются",
    "Текст в безопасной зоне, не перекрывает лицо",
    "Автопубликация по календарю в Instagram, TikTok и Facebook",
    "Пробные Reels с переносом в ленту",
    "Статистика просмотров и комментариев",
  ],
  en: [
    "OKI - a personal assistant in every section of the cabinet",
    "Reels from videos in your camera roll, no filming or editing",
    "Hooks for your niche based on viral reels mechanics",
    "Clip sorting: duplicates, dark and blurry clips removed",
    "Text in the safe zone, away from faces",
    "Scheduled autoposting to Instagram, TikTok and Facebook",
    "Trial reels that move to your grid",
    "Views and comments statistics",
  ],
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
        alternateName: ["икс рилс"],
        url: SITE_ORIGIN,
        logo: `${SITE_ORIGIN}/favicon-512.png?v=339`,
        description:
          lang === "en"
            ? "xReels is an online service that builds ready Reels and short vertical videos from videos in your camera roll."
            : "xReels - онлайн-сервис, который собирает готовые Reels и короткие вертикальные видео из видео в твоей галерее.",
        email: "sergeevmlm@gmail.com",
        sameAs: ["https://t.me/x_reels"],
        contactPoint: {
          "@type": "ContactPoint",
          contactType: "customer support",
          email: "sergeevmlm@gmail.com",
          availableLanguage: ["ru", "en"],
        },
      },
      {
        "@type": "WebSite",
        "@id": `${SITE_ORIGIN}/#website`,
        name: "xReels",
        alternateName: ["икс рилс"],
        url: SITE_ORIGIN,
        inLanguage,
        publisher: { "@id": `${SITE_ORIGIN}/#organization` },
      },
      {
        "@type": "SoftwareApplication",
        "@id": `${SITE_ORIGIN}/#app`,
        name: "xReels",
        alternateName: ["икс рилс"],
        url: SITE_ORIGIN,
        applicationCategory: "MultimediaApplication",
        operatingSystem: "Web",
        description,
        inLanguage,
        featureList: HOME_FEATURES[lang],
        publisher: { "@id": `${SITE_ORIGIN}/#organization` },
        offers: [
          {
            "@type": "Offer",
            name: lang === "en" ? "Free version" : "Бесплатная версия",
            price: "0",
            priceCurrency: "RUB",
            url: `${SITE_ORIGIN}/credits-pricing`,
          },
          {
            "@type": "Offer",
            name: lang === "en" ? "Basic subscription" : "Подписка «Базовый»",
            price: "1690",
            priceCurrency: "RUB",
            url: `${SITE_ORIGIN}/credits-pricing`,
            priceSpecification: {
              "@type": "UnitPriceSpecification",
              price: "1690",
              priceCurrency: "RUB",
              billingDuration: "P1M",
            },
          },
          {
            "@type": "Offer",
            name: lang === "en" ? "Full access subscription" : "Подписка «Полный доступ»",
            price: "4990",
            priceCurrency: "RUB",
            url: `${SITE_ORIGIN}/credits-pricing`,
            priceSpecification: {
              "@type": "UnitPriceSpecification",
              price: "4990",
              priceCurrency: "RUB",
              billingDuration: "P1M",
            },
          },
        ],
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
  extra?: {
    ogImage?: string;
    noIndex?: boolean;
    path?: string;
    title?: string;
    description?: string;
  },
) {
  const defaults = META[lang][page];
  const meta = {
    title: extra?.title ?? defaults.title,
    description: extra?.description ?? defaults.description,
    ogTitle: extra?.title ?? defaults.ogTitle,
  };
  const ogDescription =
    extra?.description ?? (page === "home" ? homeOgDescription(lang) : meta.description);
  const path = extra?.path ?? PAGE_PATH[page];
  const canonical = siteUrl(path);
  const ogImage = extra?.ogImage ?? HOME_OG_IMAGE;
  const ogLocale = lang === "en" ? "en_US" : "ru_RU";
  const tags: Array<Record<string, string>> = [
    { title: meta.title },
    { name: "description", content: meta.description },
    ...(page === "home" ? [{ name: "keywords", content: "xReels, икс рилс" }] : []),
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
  return { meta: tags, links };
}
