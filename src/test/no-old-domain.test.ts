import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { GUIDES } from "@/lib/guides-content";
import { BRAND_SITE } from "@/lib/email-templates/brand";
import { SITE_URL } from "@/lib/telegram/format";
import { SITE_ORIGIN } from "@/lib/page-meta";

// Старый домен собираем по частям, чтобы сама проверка его не содержала.
const OLD = ["xreels", "one"].join(".");

describe("старый домен не показывается людям", () => {
  it("статьи и FAQ (ru и en) без старого домена", () => {
    const all = JSON.stringify(GUIDES);
    expect(all).not.toContain(OLD);
    expect(all).toContain("xreels.fun");
  });

  it("подвал страниц статей, письма, бот и мета ведут на xreels.fun", () => {
    const footer = readFileSync(resolve(__dirname, "../components/guides/GuidePage.tsx"), "utf8");
    expect(footer).not.toContain(OLD);
    expect(footer).toContain("xreels.fun");
    expect(BRAND_SITE).toBe("https://xreels.fun");
    expect(SITE_URL).toBe("https://xreels.fun");
    expect(SITE_ORIGIN).toBe("https://xreels.fun");
  });

  it("публичная заглушка-лендинг и документация без старого домена", () => {
    for (const f of ["../../public/test-landing/index.html", "../../README.md"]) {
      expect(readFileSync(resolve(__dirname, f), "utf8")).not.toContain(OLD);
    }
  });
});
