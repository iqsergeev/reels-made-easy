import type { Lang } from "./lang-detect";
import { LANDING_SLIDER_SHOTS } from "./landing-slider";
import { YOUTUBE_CUTS_ENABLED } from "@/lib/features";

type PageId = "home" | "login" | "register" | "oferta" | "privacy";

const META: Record<
  Lang,
  Record<PageId, { title: string; description: string; ogTitle: string }>
> = {
  ru: {
    home: {
      title: "Хитрый рилс на проводе, беру на себя всё, что не хочется делать руками",
      description:
        "Сервис сам разбирает твои видео, пишет хуки под твоё направление и собирает готовые Reels. Снимать и монтировать не нужно.",
      ogTitle: "Хитрый рилс на проводе, беру на себя всё, что не хочется делать руками",
    },
    login: {
      title: "Вход - Хитрые Reels",
      description: "Войди в личный кабинет «Хитрые Reels».",
      ogTitle: "Вход - Хитрые Reels",
    },
    register: {
      title: "Регистрация - Хитрые Reels",
      description: "Создай аккаунт «Хитрые Reels» - первые ролики бесплатно.",
      ogTitle: "Регистрация - Хитрые Reels",
    },
    oferta: {
      title: "Публичная оферта - Хитрые Reels",
      description: "Условия оказания услуг сервиса «Хитрые Reels».",
      ogTitle: "Публичная оферта - Хитрые Reels",
    },
    privacy: {
      title: "Политика конфиденциальности - Хитрые Reels",
      description: "Какие данные собирает сервис «Хитрые Reels» и как они используются.",
      ogTitle: "Политика конфиденциальности - Хитрые Reels",
    },
  },
  en: {
    home: {
      title: "Clever Reels on the line, I take on everything you don't want to do by hand",
      description:
        "The service sorts your videos, writes hooks for your focus and assembles ready Reels. No filming or editing needed.",
      ogTitle: "Clever Reels on the line, I take on everything you don't want to do by hand",
    },
    login: {
      title: "Sign in - Clever Reels",
      description: "Sign in to your Clever Reels dashboard.",
      ogTitle: "Sign in - Clever Reels",
    },
    register: {
      title: "Create an account - Clever Reels",
      description: "Create a Clever Reels account - your first batch of Reels is free.",
      ogTitle: "Create an account - Clever Reels",
    },
    oferta: {
      title: "Terms of service - Clever Reels",
      description: "Terms of service for the Clever Reels product.",
      ogTitle: "Terms of service - Clever Reels",
    },
    privacy: {
      title: "Privacy policy - Clever Reels",
      description: "What data Clever Reels collects and how it is used.",
      ogTitle: "Privacy policy - Clever Reels",
    },
  },
};

const HOME_OG_DESCRIPTION: Record<Lang, string> = {
  ru: "Из твоих подложек собираем Reels с хуками под твоё направление. Автопилот публикует в Instagram и TikTok.",
  en: "From your clips we build Reels with hooks for your focus. Autopilot posts to Instagram and TikTok.",
};

/** Описание с нарезкой - оставляем, чтобы можно было вернуть флаг. */
const HOME_OG_DESCRIPTION_WITH_CUTS: Record<Lang, string> = {
  ru: "Из твоих подложек собираем Reels с хуками под твоё направление. Автопилот публикует в Instagram и TikTok, есть охватные ролики и нарезка с YouTube.",
  en: "From your clips we build Reels with hooks for your focus. Autopilot posts to Instagram and TikTok, plus reach reels and YouTube cuts.",
};

export function homeOgDescription(lang: Lang): string {
  return (YOUTUBE_CUTS_ENABLED ? HOME_OG_DESCRIPTION_WITH_CUTS : HOME_OG_DESCRIPTION)[lang];
}

export const HOME_OG_IMAGE = "https://trygrowig.com/og-share.png";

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
  extra?: { ogImage?: string; noIndex?: boolean },
) {
  const meta = META[lang][page];
  const ogDescription = page === "home" ? homeOgDescription(lang) : meta.description;
  const tags: Array<Record<string, string>> = [
    { title: meta.title },
    { name: "description", content: meta.description },
    { property: "og:title", content: meta.ogTitle },
    { property: "og:description", content: ogDescription },
    { property: "og:site_name", content: lang === "en" ? "Clever Reels" : "Хитрые Reels" },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: page === "home" ? "summary_large_image" : "summary" },
    { name: "twitter:title", content: meta.ogTitle },
    { name: "twitter:description", content: ogDescription },
  ];
  if (extra?.ogImage) {
    tags.push(
      { property: "og:image", content: extra.ogImage },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:image:type", content: "image/png" },
      { name: "twitter:image", content: extra.ogImage },
    );
  }
  if (extra?.noIndex) tags.push({ name: "robots", content: "noindex" });
  // Картинки слайдера на главной: первая с высоким приоритетом, остальные тоже в preload,
  // чтобы смена вкладки не ждала загрузки.
  // Первую картинку браузер и так предзагружает из-за fetchPriority="high" на <img>.
  const links =
    page === "home"
      ? LANDING_SLIDER_SHOTS.slice(1).map((name) => ({
          rel: "preload" as const,
          as: "image",
          href: `/landing-slider/${name}.webp`,
          type: "image/webp",
        }))
      : undefined;
  return links ? { meta: tags, links } : { meta: tags };
}
