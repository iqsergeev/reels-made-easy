import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { GUIDES } from "@/lib/guides-content";
import { BRAND_SITE } from "@/lib/email-templates/brand";
import { SITE_URL } from "@/lib/telegram/format";
import { SITE_ORIGIN } from "@/lib/page-meta";

// Старый домен собираем по частям, чтобы сама проверка его не содержала.
const OLD = ["xreels", "fun"].join(".");

describe("старый домен не показывается людям", () => {
  it("статьи и FAQ (ru и en) без старого домена", () => {
    const all = JSON.stringify(GUIDES);
    expect(all).not.toContain(OLD);
    expect(all).toContain("xreels.one");
  });

  it("подвал страниц статей, письма, бот и мета ведут на xreels.one", () => {
    const footer = readFileSync(resolve(__dirname, "../components/guides/GuidePage.tsx"), "utf8");
    expect(footer).not.toContain(OLD);
    expect(BRAND_SITE).toBe("https://xreels.one");
    expect(SITE_URL).toBe("https://xreels.one");
    expect(SITE_ORIGIN).toBe("https://xreels.one");
  });

  it("robots.txt, sitemap.xml, llms.txt, публичный лендинг и README без старого домена", () => {
    for (const f of [
      "../../public/robots.txt",
      "../../public/sitemap.xml",
      "../../public/llms.txt",
      "../../public/test-landing/index.html",
      "../../README.md",
    ]) {
      const text = readFileSync(resolve(__dirname, f), "utf8");
      expect(text).not.toContain(OLD);
      expect(text).toContain("xreels.one");
    }
  });
});
