import { describe, expect, it } from "vitest";
import { HOME_OG_IMAGE, pageHead } from "@/lib/page-meta";

function flat(meta: Array<Record<string, string>>): string {
  return JSON.stringify(meta);
}

describe("pageHead", () => {
  it("для главной на русском: site_name «Хитрые Reels», новая картинка, без 42, «партии» и длинного тире", () => {
    const { meta } = pageHead("home", "ru", { ogImage: HOME_OG_IMAGE });
    const text = flat(meta);
    expect(text).not.toMatch(/42/);
    expect(text).not.toMatch(/парти/i);
    expect(text).not.toMatch(/[\u2013\u2014]/);
    expect(text).not.toMatch(/5 видео|25 готов|рилс пачками/);
    expect(text).not.toMatch(/рилс из твоих подложек без говорящей головы/);
    expect(text).not.toMatch(/YouTube|нарезк/i);
    expect(text).not.toMatch(/Хитрые Reels - ролики из твоих подложек"/);
    expect(HOME_OG_IMAGE).toBe("https://trygrowig.com/og-share.png");
    expect(meta).toEqual(
      expect.arrayContaining([
        { property: "og:site_name", content: "Хитрые Reels" },
        { title: "Хитрый рилс на проводе, беру на себя всё, что не хочется делать руками" },
        { property: "og:title", content: "Хитрый рилс на проводе, беру на себя всё, что не хочется делать руками" },
        { name: "twitter:title", content: "Хитрый рилс на проводе, беру на себя всё, что не хочется делать руками" },
        {
          property: "og:description",
          content:
            "Из твоих подложек собираем Reels с хуками под твоё направление. Автопилот публикует в Instagram и TikTok.",
        },
        { property: "og:image", content: HOME_OG_IMAGE },
        { name: "twitter:image", content: HOME_OG_IMAGE },
      ]),
    );
  });

  it("для главной на английском ставит site_name Clever Reels и тоже без 42", () => {
    const { meta } = pageHead("home", "en", { ogImage: HOME_OG_IMAGE });
    const text = flat(meta);
    expect(text).not.toMatch(/42/);
    expect(text).not.toMatch(/[\u2013\u2014]/);
    expect(meta).toEqual(expect.arrayContaining([{ property: "og:site_name", content: "Clever Reels" }]));
    expect(meta).toEqual(expect.arrayContaining([{ property: "og:image", content: HOME_OG_IMAGE }]));
    expect(meta).toEqual(
      expect.arrayContaining([
        { title: "Clever Reels on the line, I take on everything you don't want to do by hand" },
        { property: "og:title", content: "Clever Reels on the line, I take on everything you don't want to do by hand" },
        { name: "twitter:title", content: "Clever Reels on the line, I take on everything you don't want to do by hand" },
      ]),
    );
  });
});
