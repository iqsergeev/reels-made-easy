import { describe, expect, it } from "vitest";
import { CAROUSEL_PRESETS, CAROUSEL_PRESET_IDS, PALETTE_ORDER, type CarouselDoc, type FontId, type PaletteId } from "@/lib/carousel";
import { makeZip } from "@/lib/carousel-export";
import {
  EDITORIAL_THEMES,
  isSafeBackgroundUrl,
  renderCarouselSlidePng,
  renderDocAllSlidesPng,
} from "@/lib/carousel-satori.server";

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function readPngDimensions(buf: Buffer): { width: number; height: number } {
  for (let i = 0; i < PNG_MAGIC.length; i++) {
    expect(buf[i]).toBe(PNG_MAGIC[i]);
  }
  expect(buf.subarray(12, 16).toString("ascii")).toBe("IHDR");
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

const sampleDoc: CarouselDoc = {
  v: 1,
  topic: "Как делать карусели с высоким сохранением",
  angle: "checklist",
  label: "Чек-лист xReels",
  palette: "night",
  font: "inter",
  format: "designer",
  bgIds: [],
  caption: "Сохрани этот разбор, чтобы не потерять.",
  slides: [
    {
      title: "5 приёмов, которые удерживают читателя до последнего слайда",
      subtitle: "Разбираем структуру обложки, ритм текста и финальный призыв с кириллицей: ёжик, щука, съёмка.",
      cta: "",
      username: "@alex.sergeev_live",
      alignV: "bottom",
      alignH: "left",
      showNumber: true,
    },
    {
      title: "Одна мысль на слайд - больше воздуха",
      subtitle: "- Короткий заголовок до 6 слов\n- Буллиты вместо длинной простыни\n- Контрастный акцент без визуального шума",
      cta: "",
      username: "@alex.sergeev_live",
      alignV: "center",
      alignH: "left",
      showNumber: true,
    },
    {
      title: "Сохрани перед следующей публикацией",
      subtitle: "Напиши слово «КАРУСЕЛЬ» в комментариях - отправлю чек-лист.",
      cta: "Сохранить",
      username: "@alex.sergeev_live",
      alignV: "center",
      alignH: "center",
      showNumber: true,
    },
  ],
};

describe("carousel server PNG renderer", () => {
  it("renders cover, content and CTA slides to valid 1080x1350 PNG with Cyrillic", async () => {
    const rendered = await renderDocAllSlidesPng(sampleDoc, { aspect: "4:5" });
    expect(rendered).toHaveLength(3);
    expect(rendered[0]!.slideKind).toBe("cover");
    expect(rendered[1]!.slideKind).toBe("content");
    expect(rendered[2]!.slideKind).toBe("cta");

    for (const item of rendered) {
      const dims = readPngDimensions(item.png);
      expect(dims).toEqual({ width: 1080, height: 1350 });
      expect(item.png.byteLength).toBeGreaterThan(20_000);
    }

    const zip = makeZip(rendered.map((r, i) => ({ name: `0${i + 1}.png`, data: new Uint8Array(r.png) })));
    expect(zip[0]).toBe(0x50); // 'P'
    expect(zip[1]).toBe(0x4b); // 'K'
  }, 20_000);

  it("renders 1:1 square slides at 1080x1080", async () => {
    const out = await renderCarouselSlidePng({
      slide: sampleDoc.slides[0]!,
      index: 0,
      total: 3,
      label: sampleDoc.label,
      palette: "snow",
      font: "serif",
      aspect: "1:1",
    });
    expect(readPngDimensions(out.png)).toEqual({ width: 1080, height: 1080 });
  }, 15_000);

  it("renders all 5 editorial themes and all 3 font families without error", async () => {
    const fonts: FontId[] = ["inter", "serif", "narrow"];
    for (let i = 0; i < PALETTE_ORDER.length; i++) {
      const palette: PaletteId = PALETTE_ORDER[i]!;
      const font = fonts[i % fonts.length]!;
      expect(EDITORIAL_THEMES[palette]).toBeDefined();
      const out = await renderCarouselSlidePng({
        slide: sampleDoc.slides[1]!,
        index: 1,
        total: 5,
        label: "Редакция",
        palette,
        font,
        aspect: "4:5",
      });
      expect(readPngDimensions(out.png)).toEqual({ width: 1080, height: 1350 });
    }
  }, 25_000);

  it("supports data URI background photo overlay and blocks unsafe background URLs", async () => {
    // 1x1 dark teal PNG data URI
    const tinyPngDataUrl =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    const out = await renderCarouselSlidePng({
      slide: sampleDoc.slides[0]!,
      index: 0,
      total: 3,
      label: "Фото-фон",
      palette: "night",
      font: "inter",
      backgroundUrl: tinyPngDataUrl,
    });
    expect(readPngDimensions(out.png)).toEqual({ width: 1080, height: 1350 });

    expect(isSafeBackgroundUrl(tinyPngDataUrl)).toBe(true);
    expect(isSafeBackgroundUrl("https://cdn.example.com/photo.jpg")).toBe(true);
    expect(isSafeBackgroundUrl("http://cdn.example.com/photo.jpg")).toBe(false);
    expect(isSafeBackgroundUrl("https://127.0.0.1/secret.png")).toBe(false);
    expect(isSafeBackgroundUrl("https://localhost/secret.png")).toBe(false);
    expect(isSafeBackgroundUrl("https://169.254.169.254/latest/meta-data")).toBe(false);
    expect(isSafeBackgroundUrl("https://10.0.0.1/internal.png")).toBe(false);
  }, 15_000);

  it("renders all 8 approved carousel templates (cover, alternating content, cta) to valid 1080x1350 PNGs", async () => {
    expect(CAROUSEL_PRESETS).toHaveLength(17);
    expect(CAROUSEL_PRESET_IDS).toEqual([
      "editorial",
      "dark-cinema",
      "iphone-notes",
      "newspaper",
      "swiss-poster",
      "seamless",
      "seamless-ribbon",
      "scrapbook",
      "bento",
      "retro-os",
      "cutout-collage",
      "cyber-hud",
      "comic",
      "investigation-board",
      "boarding-pass",
      "messenger",
      "rpg-hero",
    ]);

    for (const preset of CAROUSEL_PRESETS) {
      const cover = await renderCarouselSlidePng({
        preset: preset.id,
        slide: {
          title: preset.sample.title,
          subtitle: preset.sample.subtitle,
          cta: "",
          username: preset.sample.username,
          alignV: "bottom",
          alignH: "left",
          showNumber: true,
        },
        index: 0,
        total: 7,
        label: preset.sample.label,
        palette: preset.palette,
        font: preset.font,
        aspect: "4:5",
        slideKind: "cover",
      });
      expect(readPngDimensions(cover.png)).toEqual({ width: 1080, height: 1350 });
      expect(cover.png.byteLength).toBeGreaterThan(20_000);

      const content = await renderCarouselSlidePng({
        preset: preset.id,
        slide: sampleDoc.slides[1]!,
        index: 1,
        total: 7,
        label: preset.sample.label,
        palette: preset.palette,
        font: preset.font,
        aspect: "4:5",
        slideKind: "content",
      });
      expect(readPngDimensions(content.png)).toEqual({ width: 1080, height: 1350 });
      expect(content.png.byteLength).toBeGreaterThan(15_000);

      const cta = await renderCarouselSlidePng({
        preset: preset.id,
        slide: sampleDoc.slides[2]!,
        index: 6,
        total: 7,
        label: preset.sample.label,
        palette: preset.palette,
        font: preset.font,
        aspect: "4:5",
        slideKind: "cta",
      });
      expect(readPngDimensions(cta.png)).toEqual({ width: 1080, height: 1350 });
      expect(cta.png.byteLength).toBeGreaterThan(15_000);
    }
  }, 180_000);
});
