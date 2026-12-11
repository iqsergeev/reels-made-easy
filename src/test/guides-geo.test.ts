import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { GUIDES, PRODUCT_FAQ, findGuide, guidePath } from "@/lib/guides-content";
import {
  FAQ_COPY,
  HUB_COPY,
  faqJsonLd,
  fixedLangForPath,
  guideHead,
  guideJsonLd,
  hubJsonLd,
} from "@/lib/guides-meta";
import { isNoIndexPath } from "@/lib/page-meta";

const ALL_TEXT = JSON.stringify({ GUIDES, PRODUCT_FAQ, HUB_COPY, FAQ_COPY });

describe("статьи и FAQ для поиска и ИИ", () => {
  it("без длинного тире, без сторонних сервисов, на «ты»", () => {
    expect(ALL_TEXT).not.toMatch(/[\u2013\u2014]/);
    expect(ALL_TEXT).not.toMatch(/Zernio|Lovable|Supabase|lava\.top|Lava|OpenAI|Хитр/i);
    expect(ALL_TEXT).not.toMatch(/\b(вы|вам|вас|ваш|ваши|вашего|вашей)\b/i);
  });

  it("у каждой статьи есть заголовок, описание, FAQ и рабочие ссылки", () => {
    for (const lang of ["ru", "en"] as const) {
      for (const g of GUIDES[lang]) {
        expect(g.title.length).toBeGreaterThan(20);
        expect(g.description.length).toBeLessThanOrEqual(200);
        expect(g.faq.length).toBeGreaterThan(1);
        expect(g.lead).toMatch(/\./);
        for (const slug of g.related) expect(findGuide(lang, slug)).toBeTruthy();
        if (g.alternate) {
          const other = lang === "ru" ? "en" : "ru";
          expect(findGuide(other, g.alternate)?.alternate).toBe(g.slug);
        }
      }
    }
  });

  it("slug и заголовки не повторяются, у каждой статьи есть своя пара или её нет вовсе", () => {
    for (const lang of ["ru", "en"] as const) {
      const slugs = GUIDES[lang].map((g) => g.slug);
      expect(new Set(slugs).size).toBe(slugs.length);
      const titles = GUIDES[lang].map((g) => g.title);
      expect(new Set(titles).size).toBe(titles.length);
      for (const g of GUIDES[lang]) expect(g.related).not.toContain(g.slug);
    }
  });

  it("canonical, hreflang и индексация", () => {
    const g = findGuide("ru", "kak-uvelichit-ohvaty-v-instagram")!;
    const { links, meta } = guideHead(g);
    expect(links).toEqual(
      expect.arrayContaining([
        { rel: "canonical", href: "https://xreels.fun/guides/kak-uvelichit-ohvaty-v-instagram" },
        { rel: "alternate", hrefLang: "en", href: "https://xreels.fun/en/guides/how-to-increase-instagram-reach" },
      ]),
    );
    expect(JSON.stringify(meta)).not.toMatch(/noindex/);
    expect(isNoIndexPath("/guides/kak-sdelat-rils")).toBe(false);
    expect(fixedLangForPath("/en/guides/how-to-get-tiktok-followers")).toBe("en");
    expect(fixedLangForPath("/faq")).toBe("ru");
    expect(fixedLangForPath("/")).toBeNull();
  });

  it("разметка schema.org: Article, FAQPage, HowTo, CollectionPage", () => {
    const howto = JSON.stringify(guideJsonLd(findGuide("ru", "kak-sdelat-rils")!));
    expect(howto).toMatch(/"@type":"Article"/);
    expect(howto).toMatch(/"@type":"FAQPage"/);
    expect(howto).toMatch(/"@type":"HowTo"/);
    expect(howto).toMatch(/"@type":"BreadcrumbList"/);
    expect(JSON.stringify(hubJsonLd("en"))).toMatch(/CollectionPage/);
    expect(JSON.stringify(faqJsonLd("ru"))).toMatch(/Что такое xReels/);
  });

  it("sitemap и llms.txt содержат все статьи", () => {
    const xml = readFileSync(resolve(process.cwd(), "public/sitemap.xml"), "utf8");
    const llms = readFileSync(resolve(process.cwd(), "public/llms.txt"), "utf8");
    for (const lang of ["ru", "en"] as const) {
      for (const g of GUIDES[lang]) {
        const url = `https://xreels.fun${guidePath(lang, g.slug)}`;
        expect(xml).toContain(`<loc>${url}</loc>`);
        expect(llms).toContain(url);
      }
    }
    expect(xml).toContain("<loc>https://xreels.fun/faq</loc>");
    expect(llms).not.toMatch(/[\u2013\u2014]/);
    expect(llms).not.toMatch(/Zernio|Lovable|Supabase|lava/i);
  });

  it("файл ключа IndexNow лежит в public и совпадает с именем", () => {
    const dir = resolve(process.cwd(), "public");
    const keys = readdirSync(dir).filter((f) => /^[0-9a-f]{32}\.txt$/.test(f));
    expect(keys.length).toBe(1);
    expect(readFileSync(resolve(dir, keys[0]!), "utf8").trim()).toBe(keys[0]!.replace(".txt", ""));
  });
});
