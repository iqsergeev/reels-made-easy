import { HOME_OG_IMAGE, SITE_ORIGIN, normalizePathname, siteUrl } from "./page-meta";
import {
  GUIDES,
  GUIDES_UPDATED,
  PRODUCT_FAQ,
  faqPath,
  findGuide,
  guidePath,
  type Guide,
  type GuideFaq,
  type GuideLang,
} from "./guides-content";

/** Язык статей и FAQ задан адресом, а не настройкой посетителя: /en/... - английский, остальное - русский. */
export function fixedLangForPath(pathname: string): GuideLang | null {
  const p = normalizePathname(pathname);
  if (p === "/en/guides" || p.startsWith("/en/guides/") || p === "/en/faq") return "en";
  if (p === "/guides" || p.startsWith("/guides/") || p === "/faq") return "ru";
  return null;
}

type HeadInput = {
  lang: GuideLang;
  path: string;
  title: string;
  description: string;
  type: "article" | "website";
  keywords?: string[] | undefined;
  alternates?: Partial<Record<GuideLang, string>> | undefined;
};

function buildHead({ lang, path, title, description, type, keywords, alternates }: HeadInput) {
  const canonical = siteUrl(path);
  const meta: Array<Record<string, string>> = [
    { title },
    { name: "description", content: description },
    ...(keywords?.length ? [{ name: "keywords", content: keywords.join(", ") }] : []),
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:site_name", content: "xReels" },
    { property: "og:type", content: type },
    { property: "og:url", content: canonical },
    { property: "og:locale", content: lang === "en" ? "en_US" : "ru_RU" },
    { property: "og:image", content: HOME_OG_IMAGE },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:title", content: title },
    { name: "twitter:description", content: description },
    { name: "twitter:image", content: HOME_OG_IMAGE },
    { name: "robots", content: "index, follow, max-snippet:-1, max-image-preview:large" },
  ];
  if (type === "article") {
    meta.push({ property: "article:modified_time", content: GUIDES_UPDATED });
  }
  const links: Array<Record<string, string>> = [{ rel: "canonical", href: canonical }];
  const alt = { [lang]: path, ...alternates } as Partial<Record<GuideLang, string>>;
  if (alt.ru && alt.en) {
    links.push(
      { rel: "alternate", hrefLang: "ru", href: siteUrl(alt.ru) },
      { rel: "alternate", hrefLang: "en", href: siteUrl(alt.en) },
      { rel: "alternate", hrefLang: "x-default", href: siteUrl(alt.ru) },
    );
  }
  return { meta, links };
}

export function guideHead(guide: Guide) {
  const other: GuideLang = guide.lang === "en" ? "ru" : "en";
  return buildHead({
    lang: guide.lang,
    path: guidePath(guide.lang, guide.slug),
    title: guide.title,
    description: guide.description,
    type: "article",
    keywords: guide.keywords,
    alternates: guide.alternate ? { [other]: guidePath(other, guide.alternate) } : undefined,
  });
}

export const HUB_COPY: Record<GuideLang, { title: string; h1: string; description: string; lead: string }> = {
  ru: {
    title: "Как увеличить охваты и набрать подписчиков: статьи про Reels и TikTok - xReels",
    h1: "Статьи про Reels, охваты и подписчиков",
    description:
      "Практичные разборы: как поднять охваты в Instagram, набрать подписчиков в TikTok, сделать Reels и Shorts без съёмки, писать хуки и публиковать по расписанию.",
    lead: "Короткие практичные разборы о том, как расти в Reels, TikTok и Shorts: охваты, подписчики, хуки, регулярность и видео без лица. В каждой статье - что делать руками и как это автоматизировать в xReels.",
  },
  en: {
    title: "Grow reach and followers: guides on Reels and TikTok - xReels",
    h1: "Guides on Reels, reach and followers",
    description:
      "Practical guides: how to increase Instagram reach, get TikTok followers, make Reels without filming and create faceless videos for social media.",
    lead: "Short practical guides on growing with Reels, TikTok and Shorts: reach, followers, hooks, consistency and faceless videos. Each one covers the manual way and how to automate it with xReels.",
  },
};

export const FAQ_COPY: Record<GuideLang, { title: string; h1: string; description: string; lead: string }> = {
  ru: {
    title: "xReels: вопросы и ответы - сервис для Reels и коротких видео",
    h1: "Вопросы и ответы про xReels",
    description:
      "Что такое xReels, как он собирает Reels из видео в галерее, в какие соцсети публикует, безопасно ли это и сколько стоит.",
    lead: "xReels (X Reels, икс рилс) - онлайн-сервис, который собирает готовые Reels из видео в твоей галерее: пишет хуки под твою нишу и публикует ролики по календарю. Ниже - ответы на частые вопросы.",
  },
  en: {
    title: "xReels FAQ - a service for Reels and short videos",
    h1: "xReels: questions and answers",
    description:
      "What xReels is, how it builds Reels from your camera roll, which networks it posts to, whether it is safe and how much it costs.",
    lead: "xReels (X Reels) is an online service that builds ready Reels from videos in your camera roll: it writes hooks for your niche and posts reels on a schedule. Answers to common questions below.",
  },
};

export function hubHead(lang: GuideLang) {
  const c = HUB_COPY[lang];
  return buildHead({
    lang,
    path: guidePath(lang),
    title: c.title,
    description: c.description,
    type: "website",
    alternates: { ru: guidePath("ru"), en: guidePath("en") },
  });
}

export function faqHead(lang: GuideLang) {
  const c = FAQ_COPY[lang];
  return buildHead({
    lang,
    path: faqPath(lang),
    title: c.title,
    description: c.description,
    type: "website",
    alternates: { ru: faqPath("ru"), en: faqPath("en") },
  });
}

const ORG_ID = `${SITE_ORIGIN}/#organization`;
const APP_ID = `${SITE_ORIGIN}/#app`;

function faqPageLd(url: string, faq: GuideFaq[], lang: GuideLang) {
  return {
    "@type": "FAQPage",
    "@id": `${url}#faq`,
    inLanguage: lang,
    mainEntity: faq.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };
}

function breadcrumbLd(lang: GuideLang, items: Array<{ name: string; path: string }>) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: it.name,
      item: siteUrl(it.path),
    })),
    inLanguage: lang,
  };
}

const HOME_CRUMB: Record<GuideLang, string> = { ru: "Главная", en: "Home" };
const HUB_CRUMB: Record<GuideLang, string> = { ru: "Статьи", en: "Guides" };

export function guideJsonLd(guide: Guide) {
  const url = siteUrl(guidePath(guide.lang, guide.slug));
  const graph: Array<Record<string, unknown>> = [
    {
      "@type": "Article",
      "@id": `${url}#article`,
      headline: guide.h1,
      description: guide.description,
      inLanguage: guide.lang,
      datePublished: GUIDES_UPDATED,
      dateModified: GUIDES_UPDATED,
      mainEntityOfPage: url,
      url,
      image: HOME_OG_IMAGE,
      keywords: guide.keywords.join(", "),
      author: { "@type": "Organization", "@id": ORG_ID, name: "xReels", url: SITE_ORIGIN },
      publisher: { "@type": "Organization", "@id": ORG_ID, name: "xReels", url: SITE_ORIGIN },
      about: { "@id": APP_ID },
    },
    faqPageLd(url, guide.faq, guide.lang),
    breadcrumbLd(guide.lang, [
      { name: HOME_CRUMB[guide.lang], path: "/" },
      { name: HUB_CRUMB[guide.lang], path: guidePath(guide.lang) },
      { name: guide.h1, path: guidePath(guide.lang, guide.slug) },
    ]),
  ];
  if (guide.howTo) {
    graph.push({
      "@type": "HowTo",
      "@id": `${url}#howto`,
      name: guide.howTo.name,
      description: guide.howTo.description,
      inLanguage: guide.lang,
      tool: { "@type": "HowToTool", name: "xReels", url: SITE_ORIGIN },
      step: guide.howTo.steps.map((s, i) => ({
        "@type": "HowToStep",
        position: i + 1,
        name: s.name,
        text: s.text,
        url: `${url}#step-${i + 1}`,
      })),
    });
  }
  return { "@context": "https://schema.org", "@graph": graph };
}

export function hubJsonLd(lang: GuideLang) {
  const url = siteUrl(guidePath(lang));
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": `${url}#page`,
        name: HUB_COPY[lang].h1,
        description: HUB_COPY[lang].description,
        url,
        inLanguage: lang,
        publisher: { "@id": ORG_ID },
        hasPart: GUIDES[lang].map((g) => ({
          "@type": "Article",
          headline: g.h1,
          url: siteUrl(guidePath(lang, g.slug)),
        })),
      },
      breadcrumbLd(lang, [
        { name: HOME_CRUMB[lang], path: "/" },
        { name: HUB_CRUMB[lang], path: guidePath(lang) },
      ]),
    ],
  };
}

export function faqJsonLd(lang: GuideLang) {
  const url = siteUrl(faqPath(lang));
  return {
    "@context": "https://schema.org",
    "@graph": [faqPageLd(url, PRODUCT_FAQ[lang], lang)],
  };
}

export function ldScript(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

/** Для маршрутов $slug: статья или undefined. */
export function guideFor(lang: GuideLang, slug: string | undefined): Guide | undefined {
  return slug ? findGuide(lang, slug) : undefined;
}
