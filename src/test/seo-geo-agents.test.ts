import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { seoRedirect } from "@/server";
import { MCP_TOOLS, mcpManifestJson, openApiJson, productJson } from "@/lib/product-facts";
import { infoHead } from "@/lib/info-meta";
import { guideUpdated } from "@/lib/guide-dates";

const read = (f: string) => readFileSync(resolve(process.cwd(), f), "utf8");
const PROVIDERS = /kie.ai|elevenlabs|openai|zernio|lovable|supabase|lava|fal.ai|heygen/i;

describe("SEO-редиректы", () => {
  it("www ведёт на xreels.one с тем же путём", () => {
    const r = seoRedirect(new Request("https://www.xreels.one/guides/kak-sdelat-rils?a=1"));
    expect(r?.status).toBe(301);
    expect(r?.headers.get("location")).toBe("https://xreels.one/guides/kak-sdelat-rils?a=1");
  });
  it("завершающий слэш убирается постоянно", () => {
    const r = seoRedirect(new Request("https://xreels.one/guides/"));
    expect(r?.status).toBe(301);
    expect(r?.headers.get("location")).toBe("https://xreels.one/guides");
  });
  it("/en ведёт на английские статьи, /for-agents на /ai", () => {
    expect(seoRedirect(new Request("https://xreels.one/en"))?.headers.get("location")).toBe(
      "https://xreels.one/en/guides",
    );
    expect(seoRedirect(new Request("https://xreels.one/for-agents"))?.headers.get("location")).toBe(
      "https://xreels.one/ai",
    );
  });
  it("обычные страницы, API и POST не трогает", () => {
    expect(seoRedirect(new Request("https://xreels.one/guides"))).toBeNull();
    expect(seoRedirect(new Request("https://xreels.one/"))).toBeNull();
    expect(seoRedirect(new Request("https://xreels.one/api/x/"))).toBeNull();
    expect(seoRedirect(new Request("https://xreels.one/guides/", { method: "POST" }))).toBeNull();
  });
});

describe("описания для ИИ-агентов", () => {
  it("product.json, openapi и манифест MCP без сторонних сервисов и слова «тариф»", () => {
    for (const data of [productJson(), openApiJson(), mcpManifestJson()]) {
      const text = JSON.stringify(data);
      expect(text).not.toMatch(PROVIDERS);
      expect(text).not.toMatch(/тариф/i);
      expect(text).not.toMatch(/[–—]/);
    }
    expect(productJson().subscriptions.map((s) => s.price)).toEqual([0, 1690, 4990]);
  });
  it("список инструментов совпадает с MCP-сервером", () => {
    const src = read("src/lib/mcp.server.ts");
    const names = [...src.matchAll(/^\s+name: "([a-z_]+)",$/gm)].map((m) => m[1]);
    for (const t of MCP_TOOLS) expect(names).toContain(t.name);
    for (const n of names) expect(MCP_TOOLS.map((t) => t.name)).toContain(n);
  });
  it("llms.txt и llms-full.txt содержат актуальные цены и ключевые страницы", () => {
    const llms = read("public/llms.txt");
    const full = read("public/llms-full.txt");
    expect(llms).toContain("1,690 RUB");
    expect(llms).not.toContain("1,590");
    for (const u of ["/about", "/ai", "/llms-full.txt", "/api/public/product.json"])
      expect(llms).toContain("https://xreels.one" + u);
    expect(full).toContain("### Что такое xReels?");
    expect(full).not.toMatch(/[–—]/);
  });
  it("robots.txt явно пускает ИИ-роботов, sitemap содержит новые страницы", () => {
    const robots = read("public/robots.txt");
    for (const bot of [
      "GPTBot",
      "OAI-SearchBot",
      "ChatGPT-User",
      "PerplexityBot",
      "ClaudeBot",
      "Google-Extended",
      "YandexBot",
    ]) {
      expect(robots).toContain("User-agent: " + bot);
    }
    const xml = read("public/sitemap.xml");
    for (const u of ["/about", "/en/about", "/ai", "/en/ai", "/credits-pricing"])
      expect(xml).toContain("<loc>https://xreels.one" + u + "</loc>");
  });
  it("страницы о сервисе и для агентов с canonical и hreflang", () => {
    const h = infoHead("about", "ru");
    expect(h.links).toEqual(
      expect.arrayContaining([
        { rel: "canonical", href: "https://xreels.one/about" },
        { rel: "alternate", hrefLang: "en", href: "https://xreels.one/en/about" },
      ]),
    );
  });
  it("даты ИИ-новостей новее общей даты статей", () => {
    expect(guideUpdated("qwen-audio-4-ozvuchka-raspoznavanie-rechi-dlya-video")).toBe("2026-12-31");
    expect(guideUpdated("kak-sdelat-rils")).toBe("2026-12-27");
  });
});
