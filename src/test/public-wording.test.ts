import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { GUIDES, PRODUCT_FAQ } from "@/lib/guides-content";

const read = (f: string) => readFileSync(resolve(process.cwd(), f), "utf8");

const FACTORY = /контент[\s\-_\u2010\u2011\u2013\u2014]*завод/iu;
const THREE_FREE = [
  /(?:перв(?:ые|ых|ым)|first)\s+(?:три|тр[её]х|3|three)\s+(?:(?:готовых|бесплатных|free)\s+)?(?:ролик|рилс|reels?|видео|videos?)/iu,
  /(?:^|[^\p{L}\p{N}])(?:три|тр[её]х|тремя|3|three)\s+(?:бесплатн\p{L}*|free|готовых|finished)\s*(?:ролик|рилс|подлож|reels?|видео|videos?)/iu,
  /(?:^|[^\p{L}\p{N}])(?:три|3|three)\s+(?:ролик\p{L}*|reels?|видео|videos?)\s+(?:бесплатно|for free|are free|free)/iu,
];

function strings(value: unknown, key = ""): string[] {
  if (key === "slug" || key === "alternate" || key === "related") return [];
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap((v) => strings(v));
  if (value && typeof value === "object") {
    return Object.entries(value).flatMap(([k, v]) => strings(v, k));
  }
  return [];
}

// Адреса статей остаются прежними, поэтому ссылки со старыми slug не считаем нарушением.
function withoutUrls(text: string): string {
  return text.replace(/https?:\/\/[^\s)<>"]+/g, "");
}

const publicTexts: Array<[string, string]> = [
  ["статьи", [...GUIDES.ru, ...GUIDES.en].flatMap((g) => strings(g)).join("\n")],
  ["FAQ", strings(PRODUCT_FAQ).join("\n")],
  ...[
    "public/llms.txt",
    "public/llms-full.txt",
    "public/sitemap.xml",
    "src/lib/landing-content.ts",
    "src/components/landing/site/copy.ts",
    "src/lib/product-facts.ts",
    "src/lib/page-meta.ts",
    "src/lib/info-meta.ts",
    "src/lib/guides-meta.ts",
    "src/components/guides/InfoPage.tsx",
    "src/components/guides/GuidePage.tsx",
  ].map((f): [string, string] => [f, withoutUrls(read(f))]),
];

describe("публичные формулировки", () => {
  it("распознаёт запрещённые формулировки", () => {
    for (const s of ["Контент-завод", "контент-заводом", "КОНТЕНТ ЗАВОДА"]) {
      expect(FACTORY.test(s)).toBe(true);
    }
    for (const s of [
      "Первые три ролика бесплатно",
      "первые 3 ролика собираются бесплатно",
      "Your first three reels are free",
      "Три готовых ролика бесплатно",
      "3 бесплатных ролика",
    ]) {
      expect(THREE_FREE.some((r) => r.test(s))).toBe(true);
    }
    expect(THREE_FREE.some((r) => r.test("Первые 3 секунды решают всё"))).toBe(false);
  });

  it.each(publicTexts)("%s: нет слова «контент-завод»", (_name, text) => {
    const matches = text.split("\n").filter((line) => FACTORY.test(line));
    expect(matches.map((m) => m.slice(0, 200))).toEqual([]);
  });

  it.each([
    ...publicTexts,
    ...[
      "src/lib/cabinet-help.ts",
      "src/lib/cabinet-i18n/ru.ts",
      "src/lib/cabinet-i18n/en.ts",
      "src/lib/unpack.ts",
    ].map((f): [string, string] => [f, read(f)]),
  ])("%s: нет утверждения о трёх бесплатных роликах", (_name, text) => {
    const matches = text.split("\n").filter((line) => THREE_FREE.some((r) => r.test(line)));
    expect(matches.map((m) => m.slice(0, 200))).toEqual([]);
  });

  it("FAQ на русском и английском говорит о пяти бесплатных роликах", () => {
    const ru = PRODUCT_FAQ.ru.find((f) => f.q === "Сколько стоит xReels?")!;
    const en = PRODUCT_FAQ.en.find((f) => f.q === "How much does xReels cost?")!;
    expect(ru.a).toContain("до 5 роликов");
    expect(en.a).toContain("up to 5 reels");
  });
});
