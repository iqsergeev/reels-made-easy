import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  HOME_OG_IMAGE,
  homeJsonLd,
  homeJsonLdScript,
  isNoIndexPath,
  needsShellNoIndex,
  pageHead,
  SITE_ORIGIN,
  siteUrl,
} from "@/lib/page-meta";

function flat(meta: Array<Record<string, string>>): string {
  return JSON.stringify(meta);
}

describe("pageHead", () => {
  it.each(["ru", "en"] as const)("не загружает скриншоты кабинета до прокрутки (%s)", (lang) => {
    const { links } = pageHead("home", lang);
    expect(links.some((l) => l["rel"] === "preload" && l["href"]?.includes("/landing-slider/"))).toBe(false);
  });

  it("для главной на русском: бренд xReels, canonical, JSON-LD, без длинного тире и без обещания числа роликов", () => {
    const { meta, links } = pageHead("home", "ru", { ogImage: HOME_OG_IMAGE });
    const text = flat(meta);
    expect(text).not.toMatch(/42/);
    expect(text).not.toMatch(/парти/i);
    expect(text).not.toMatch(/[\u2013\u2014]/);
    expect(text).not.toMatch(/5 видео|25 готов|рилс пачками|900/);
    expect(text).not.toMatch(/рилс из твоих подложек без говорящей головы/);
    expect(text).not.toMatch(/YouTube|нарезк/i);
    expect(text).not.toMatch(/Lovable|OpenAI|Zernio|хитр/i);
    expect(text).toMatch(/xReels/);
    expect(text).not.toMatch(/X Reels/);
    expect(HOME_OG_IMAGE).toBe("https://xreels.fun/og-share.png");
    expect(meta).toEqual(
      expect.arrayContaining([
        { property: "og:site_name", content: "xReels" },
        {
          title:
            "xReels на проводе - беру на себя всё, что не хочется делать руками",
        },
        {
          property: "og:title",
          content: "xReels на проводе - беру на себя всё, что не хочется делать руками",
        },
        {
          name: "twitter:title",
          content: "xReels на проводе - беру на себя всё, что не хочется делать руками",
        },
        {
          name: "description",
          content:
            "xReels сам разбирает твои видео, пишет хуки и собирает готовые Reels. Снимать и монтировать не нужно.",
        },
        {
          property: "og:description",
          content:
            "xReels собирает Reels с хуками из твоих подложек. Автопилот публикует в Instagram и TikTok.",
        },
        { property: "og:image", content: HOME_OG_IMAGE },
        { property: "og:image:width", content: "1200" },
        { property: "og:image:height", content: "630" },
        { name: "twitter:image", content: HOME_OG_IMAGE },
        { property: "og:url", content: "https://xreels.fun/" },
        { property: "og:locale", content: "ru_RU" },
        { name: "keywords", content: "xReels, икс рилс" },
      ]),
    );
    expect(text).toMatch(/икс рилс/);
    expect(links).toEqual(expect.arrayContaining([{ rel: "canonical", href: "https://xreels.fun/" }]));
  });

  it("для главной на английском ставит бренд xReels, site_name xReels и тоже без 42", () => {
    const { meta } = pageHead("home", "en", { ogImage: HOME_OG_IMAGE });
    const text = flat(meta);
    expect(text).not.toMatch(/42/);
    expect(text).not.toMatch(/[\u2013\u2014]/);
    expect(text).not.toMatch(/X Reels/);
    expect(meta).toEqual(expect.arrayContaining([{ property: "og:site_name", content: "xReels" }]));
    expect(meta).toEqual(expect.arrayContaining([{ property: "og:image", content: HOME_OG_IMAGE }]));
    expect(meta).toEqual(expect.arrayContaining([{ property: "og:locale", content: "en_US" }]));
    expect(meta).toEqual(
      expect.arrayContaining([
        {
          title:
            "xReels on the line - I take on everything you don't want to do by hand",
        },
        {
          property: "og:title",
          content: "xReels on the line - I take on everything you don't want to do by hand",
        },
        {
          name: "twitter:title",
          content: "xReels on the line - I take on everything you don't want to do by hand",
        },
      ]),
    );
  });

  it("на входе, регистрации и восстановлении пароля ставит noindex, xReels и og-картинку сайта", () => {
    for (const page of ["login", "register", "forgot-password", "reset-password"] as const) {
      const { meta, links } = pageHead(page, "ru", { noIndex: true });
      expect(meta).toEqual(expect.arrayContaining([{ name: "robots", content: "noindex" }]));
      expect(flat(meta)).toMatch(/xReels/);
      expect(meta).toEqual(expect.arrayContaining([{ property: "og:image", content: HOME_OG_IMAGE }]));
      expect(links).toEqual(
        expect.arrayContaining([
          { rel: "canonical", href: `${SITE_ORIGIN}/${page === "login" ? "login" : page}` },
        ]),
      );
    }
  });
});

describe("json-ld and paths", () => {
  it("JSON-LD содержит Organization, WebSite, SoftwareApplication и альтернативные имена", () => {
    const data = homeJsonLd("ru");
    const raw = JSON.stringify(data);
    expect(raw).toMatch(/Organization/);
    expect(raw).toMatch(/WebSite/);
    expect(raw).toMatch(/SoftwareApplication/);
    expect(raw).not.toMatch(/X Reels/);
    expect(raw).toMatch(/икс рилс/);
    expect(raw).toMatch(/xReels/);
    expect(raw).not.toMatch(/Lovable|OpenAI|Zernio|хитр/i);
    expect(homeJsonLdScript("ru")).toContain("SoftwareApplication");
  });

  it("закрывает кабинет, вход и API от индекса и считает канонический адрес", () => {
    expect(isNoIndexPath("/cabinet")).toBe(true);
    expect(isNoIndexPath("/cabinet/")).toBe(true);
    expect(isNoIndexPath("/login")).toBe(true);
    expect(isNoIndexPath("/register")).toBe(true);
    expect(isNoIndexPath("/presentation")).toBe(true);
    expect(isNoIndexPath("/api/public/worker/claim")).toBe(true);
    expect(isNoIndexPath("/")).toBe(false);
    expect(isNoIndexPath("/privacy")).toBe(false);
    expect(isNoIndexPath("/oferta")).toBe(false);
    expect(needsShellNoIndex("/cabinet")).toBe(true);
    expect(needsShellNoIndex("/login")).toBe(false);
    expect(needsShellNoIndex("/")).toBe(false);
    expect(siteUrl("/")).toBe("https://xreels.fun/");
    expect(siteUrl("/privacy")).toBe("https://xreels.fun/privacy");
  });
});

describe("robots.txt and sitemap.xml", () => {
  it("robots.txt закрывает кабинет и служебные пути и указывает sitemap", () => {
    const robots = readFileSync(resolve(process.cwd(), "public/robots.txt"), "utf8");
    expect(robots).toMatch(/User-agent: \*/);
    expect(robots).toMatch(/Disallow: \/cabinet/);
    expect(robots).toMatch(/Disallow: \/login/);
    expect(robots).toMatch(/Disallow: \/register/);
    expect(robots).toMatch(/Disallow: \/forgot-password/);
    expect(robots).toMatch(/Disallow: \/reset-password/);
    expect(robots).toMatch(/Disallow: \/presentation/);
    expect(robots).toMatch(/Disallow: \/api\//);
    expect(robots).toMatch(/Sitemap: https:\/\/xreels\.fun\/sitemap\.xml/);
    expect(robots).not.toMatch(/Disallow: \/privacy/);
    expect(robots).not.toMatch(/Disallow: \/$/);
  });

  it("sitemap.xml содержит только публичные страницы", () => {
    const xml = readFileSync(resolve(process.cwd(), "public/sitemap.xml"), "utf8");
    expect(xml).toMatch(/https:\/\/xreels\.fun\//);
    expect(xml).toMatch(/https:\/\/xreels\.fun\/privacy/);
    expect(xml).toMatch(/https:\/\/xreels\.fun\/oferta/);
    expect(xml).not.toMatch(/\/cabinet/);
    expect(xml).not.toMatch(/\/login/);
    expect(xml).not.toMatch(/\/register/);
    expect(xml).not.toMatch(/\/presentation/);
  });
});

describe("old brand titles must not return", () => {
  it("не возвращает «Хитрый рилс на проводе…» и «Хитрые Reels - личный кабинет»", () => {
    const { meta } = pageHead("home", "ru", { ogImage: HOME_OG_IMAGE });
    const text = flat(meta);
    expect(text).not.toMatch(/Хитрый рилс/i);
    expect(text).not.toMatch(/Хитрые Reels/i);
    const paths = [
      "src/lib/page-meta.ts",
      "src/lib/landing-content.ts",
      "src/lib/cabinet-i18n/ru.ts",
      "src/lib/cabinet-i18n/en.ts",
      "public/site.webmanifest",
    ];
    const blob = paths.map((f) => readFileSync(resolve(process.cwd(), f), "utf8")).join("\n");
    expect(blob).not.toMatch(/Хитрый рилс на проводе/i);
    expect(blob).not.toMatch(/Хитрые Reels - личный кабинет/i);
    expect(blob).not.toMatch(/Hitrye Reels/);
  });
});
