import { describe, expect, it } from "vitest";
import {
  extractSiteText,
  fallbackBrief,
  guessNiche,
  isInstagramUrl,
  normalizeSiteUrl,
} from "@/lib/brief-infer";

describe("site link", () => {
  it("adds https and keeps public sites", () => {
    expect(normalizeSiteUrl("mysite.ru")).toBe("https://mysite.ru/");
    expect(normalizeSiteUrl(" http://shop.example.com/about#top ")).toBe("http://shop.example.com/about");
    expect(normalizeSiteUrl("")).toBeNull();
  });
  it("rejects internal addresses, IPs, odd ports and other schemes", () => {
    for (const bad of [
      "http://localhost:3000",
      "http://127.0.0.1",
      "http://169.254.169.254/latest",
      "http://[::1]/",
      "http://intranet",
      "http://router.local",
      "ftp://example.com",
      "javascript:alert(1)",
      "https://user:pass@example.com",
      "https://example.com:8443",
    ]) {
      expect(normalizeSiteUrl(bad), bad).toBeNull();
    }
  });
  it("recognises Instagram links (they cannot be read without login)", () => {
    expect(isInstagramUrl(normalizeSiteUrl("instagram.com/someone"))).toBe(true);
    expect(isInstagramUrl(normalizeSiteUrl("https://www.instagram.com/someone/"))).toBe(true);
    expect(isInstagramUrl(normalizeSiteUrl("myinstagram.com"))).toBe(false);
  });
});

describe("site text", () => {
  it("takes title, description and visible text, without scripts", () => {
    const html = `<html><head><title>Студия &laquo;Ногти&raquo; &amp; брови</title>
      <meta name="description" content="Маникюр у метро">
      <script>var secret = 1</script><style>.a{}</style></head>
      <body><h1>Маникюр за час</h1><p>Запись&nbsp;онлайн</p></body></html>`;
    const text = extractSiteText(html);
    expect(text).toContain("брови");
    expect(text).toContain("Маникюр у метро");
    expect(text).toContain("Маникюр за час Запись онлайн");
    expect(text).not.toContain("secret");
  });
  it("is capped", () => {
    expect(extractSiteText(`<p>${"а".repeat(5000)}</p>`, 100)).toHaveLength(100);
  });
});

describe("fallback inference (model unavailable)", () => {
  it("guesses directions from keywords in Russian and English", () => {
    expect(guessNiche("Помогаю купить квартиру в новостройке, ипотека")).toBe("realty");
    expect(guessNiche("Ипотечный брокер, real estate")).toBe("realty");
    expect(guessNiche("Сетевой бизнес, строю команду дистрибьюторов")).toBe("mlm");
    expect(guessNiche("Network marketing, MLM")).toBe("mlm");
    expect(guessNiche("Психолог, консультации онлайн")).toBe("blog");
    expect(guessNiche("Таролог, расклады")).toBe("blog");
    expect(guessNiche("Личный блог про жизнь")).toBe("blog");
    expect(guessNiche("просто иду")).toBeNull();
  });
  it("builds a usable brief: direction (personal blog / expert by default), product from the first sentence, tone", () => {
    expect(fallbackBrief("Просто иду и пишу. Иногда.")).toEqual({
      niche: "blog",
      product: "Просто иду и пишу.",
      audience: "",
      tone: "ty",
      notes: [],
    });
    expect(fallbackBrief("Помогу вам с ипотекой").tone).toBe("vy");
    expect(fallbackBrief("Помогаю", "Квартиры в новостройках").niche).toBe("realty");
  });
});
