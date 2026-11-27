import { describe, expect, it } from "vitest";
import { pageHead } from "@/lib/page-meta";

function flat(meta: Array<Record<string, string>>): string {
  return JSON.stringify(meta);
}

describe("pageHead", () => {
  it("для главной на русском: site_name «Хитрые Reels», без 42, «партии» и длинного тире", () => {
    const { meta } = pageHead("home", "ru", { ogImage: "https://trygrowig.com/share.jpg" });
    const text = flat(meta);
    expect(text).not.toMatch(/42/);
    expect(text).not.toMatch(/парти/i);
    expect(text).not.toMatch(/[\u2013\u2014]/);
    expect(text).not.toMatch(/5 видео|25 готов|рилс пачками/);
    expect(meta).toEqual(
      expect.arrayContaining([{ property: "og:site_name", content: "Хитрые Reels" }]),
    );
    expect(meta).toEqual(
      expect.arrayContaining([
        { property: "og:title", content: "Хитрые Reels - ролики из твоих подложек" },
      ]),
    );
  });

  it("для главной на английском ставит site_name Clever Reels и тоже без 42", () => {
    const { meta } = pageHead("home", "en");
    const text = flat(meta);
    expect(text).not.toMatch(/42/);
    expect(text).not.toMatch(/[\u2013\u2014]/);
    expect(meta).toEqual(expect.arrayContaining([{ property: "og:site_name", content: "Clever Reels" }]));
  });
});
