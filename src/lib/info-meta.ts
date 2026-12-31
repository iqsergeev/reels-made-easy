import { HOME_OG_IMAGE, siteUrl } from "./page-meta";
import type { GuideLang } from "./guides-content";

type Kind = "about" | "ai";

const COPY: Record<Kind, Record<GuideLang, { title: string; description: string }>> = {
  about: {
    ru: {
      title: "Что такое xReels: о сервисе, возможности и подписки",
      description:
        "xReels собирает готовые Reels из видео в галерее, пишет хуки под нишу и публикует ролики по расписанию. Для кого сервис, что умеет, сколько стоит и кто его делает.",
    },
    en: {
      title: "What is xReels: about the service, features and subscriptions",
      description:
        "xReels builds ready Reels from camera roll videos, writes hooks for your niche and posts on a schedule. Who it is for, what it does, pricing and who runs it.",
    },
  },
  ai: {
    ru: {
      title: "xReels для ИИ-агентов: MCP-сервер, инструменты и машиночитаемые описания",
      description:
        "Как подключить ИИ-ассистента к xReels через MCP-сервер, список инструментов MCP и ссылки на llms.txt, product.json, openapi.json и манифест MCP.",
    },
    en: {
      title: "xReels for AI agents: MCP server, tools and machine-readable descriptions",
      description:
        "How to connect an AI assistant to xReels through the MCP server, the list of MCP tools and links to llms.txt, product.json, openapi.json and the MCP manifest.",
    },
  },
};

export function infoHead(kind: Kind, lang: GuideLang) {
  const c = COPY[kind][lang];
  const ru = "/" + kind;
  const en = "/en/" + kind;
  const canonical = siteUrl(lang === "en" ? en : ru);
  return {
    meta: [
      { title: c.title },
      { name: "description", content: c.description },
      { property: "og:title", content: c.title },
      { property: "og:description", content: c.description },
      { property: "og:site_name", content: "xReels" },
      { property: "og:type", content: "website" },
      { property: "og:url", content: canonical },
      { property: "og:locale", content: lang === "en" ? "en_US" : "ru_RU" },
      { property: "og:image", content: HOME_OG_IMAGE },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: c.title },
      { name: "twitter:description", content: c.description },
      { name: "twitter:image", content: HOME_OG_IMAGE },
      { name: "robots", content: "index, follow, max-snippet:-1, max-image-preview:large" },
    ],
    links: [
      { rel: "canonical", href: canonical },
      { rel: "alternate", hrefLang: "ru", href: siteUrl(ru) },
      { rel: "alternate", hrefLang: "en", href: siteUrl(en) },
      { rel: "alternate", hrefLang: "x-default", href: siteUrl(ru) },
    ],
  };
}
