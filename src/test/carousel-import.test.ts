import { describe, expect, it } from "vitest";
import {
  aspectLabel,
  aspectSupported,
  deterministicUuid,
  importFingerprint,
  readSlideImageInfo,
} from "@/lib/carousel-import";
import {
  importedSlideCount,
  importedSlideUrls,
  isImportedCarousel,
} from "@/lib/carousel-import-view";
import { resolveScheduleMoment, scheduleCarouselForMcp } from "@/lib/mcp-carousel";
import { mcpImportCarouselArgs, normalizeSlideArg } from "@/lib/mcp-import-carousel";
import { generatedToCalendarItem } from "@/lib/mediaplan-generated-item";
import type { GeneratedItem } from "@/lib/content.functions";

function png(w: number, h: number): Uint8Array {
  const b = new Uint8Array(32);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, w);
  new DataView(b.buffer).setUint32(20, h);
  return b;
}
function jpg(w: number, h: number): Uint8Array {
  return new Uint8Array([
    0xff,
    0xd8,
    0xff,
    0xe0,
    0,
    4,
    0,
    0,
    0xff,
    0xc0,
    0,
    17,
    8,
    h >> 8,
    h & 255,
    w >> 8,
    w & 255,
    3,
    0,
    0,
    0,
    0,
    0,
    0,
  ]);
}

const doc = {
  v: 1,
  topic: "Готовая карусель",
  angle: "checklist",
  label: "",
  slides: [
    {
      title: "",
      subtitle: "",
      cta: "",
      username: "",
      alignV: "center",
      alignH: "left",
      showNumber: true,
    },
  ],
  caption: "Описание",
  palette: "night",
  font: "inter",
  format: "designer",
  bgIds: [],
};

describe("импорт готовой карусели", () => {
  it("читает размеры PNG и JPG", () => {
    expect(readSlideImageInfo(png(1080, 1350))).toMatchObject({
      ext: "png",
      width: 1080,
      height: 1350,
    });
    expect(readSlideImageInfo(jpg(1080, 1350))).toMatchObject({
      ext: "jpg",
      width: 1080,
      height: 1350,
    });
    expect(readSlideImageInfo(new Uint8Array(30))).toBeNull();
  });

  it("распознаёт пропорции 4:5, 3:4, 1:1 и отклоняет слишком узкие", () => {
    expect(aspectLabel(1080, 1350)).toBe("4:5");
    expect(aspectLabel(1080, 1440)).toBe("3:4");
    expect(aspectLabel(1080, 1080)).toBe("1:1");
    expect(aspectSupported(1080, 1350)).toBe(true);
    expect(aspectSupported(1080, 1440)).toBe(true);
    expect(aspectSupported(1080, 1920)).toBe(false);
  });

  it("отпечаток зависит от порядка слайдов и пользователя", () => {
    const a = importFingerprint("u1", ["a", "b"]);
    expect(importFingerprint("u1", ["a", "b"])).toBe(a);
    expect(importFingerprint("u1", ["b", "a"])).not.toBe(a);
    expect(importFingerprint("u2", ["a", "b"])).not.toBe(a);
    expect(deterministicUuid(a)).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it("узнаёт импортированную карусель и число слайдов", () => {
    const params = { imported_carousel: true, imported_slide_urls: ["u1", "u2", "u3"] };
    expect(isImportedCarousel(params)).toBe(true);
    expect(importedSlideUrls(params)).toHaveLength(3);
    expect(importedSlideCount(params)).toBe(3);
    expect(isImportedCarousel({ carousel: "{}" })).toBe(false);
  });

  it("принимает слайды строкой, id и ссылкой, 2-20 штук", () => {
    expect(
      mcpImportCarouselArgs.safeParse({
        slides: ["upload_a.jpg", { url: "https://example.com/b.png" }],
      }).success,
    ).toBe(true);
    expect(mcpImportCarouselArgs.safeParse({ slides: ["upload_a.jpg"] }).success).toBe(false);
    expect(mcpImportCarouselArgs.safeParse({ slides: Array(21).fill("x") }).success).toBe(false);
    expect(normalizeSlideArg("https://example.com/a.png")).toEqual({
      url: "https://example.com/a.png",
    });
    expect(normalizeSlideArg("upload_abc.jpg")).toEqual({ mediaId: "upload_abc.jpg" });
  });
});

describe("schedule_carousel для импортированной карусели", () => {
  it("date + time считаются по Москве", () => {
    const m = resolveScheduleMoment(
      { date: "2027-01-05", time: "18:00" },
      Date.parse("2027-01-01T00:00:00Z"),
    );
    expect(m).toEqual({ ok: true, iso: "2027-01-05T15:00:00.000Z" });
  });

  it("ставит импортированную карусель на выбранный аккаунт с описанием", async () => {
    const calls: unknown[] = [];
    const res = await scheduleCarouselForMcp(
      "u1",
      {
        carouselId: "11111111-1111-4111-8111-111111111111",
        account: "@xreels.fun",
        date: "2027-01-05",
        time: "18:00",
        caption: "Текст\n\nПризыв\n\n#a #b #c #d #e",
      },
      {
        loadCarousel: async () => ({ kind: "carousel", status: "ready" }),
        loadAccounts: async () => [
          { id: "acc1", platform: "instagram", username: "xreels.fun", covered: true },
        ],
        schedule: async (p) => {
          calls.push(p);
          return { ok: true, status: "scheduled", scheduledFor: p.scheduledFor };
        },
        nowMs: () => Date.parse("2027-01-01T00:00:00Z"),
      },
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.payload["scheduledFor"]).toBe("2027-01-05T15:00:00.000Z");
      expect(String(res.payload["scheduledMoscow"])).toContain("МСК");
    }
    expect(calls[0]).toMatchObject({
      accountIds: ["acc1"],
      scheduledFor: "2027-01-05T15:00:00.000Z",
    });
  });

  it("медиаплан показывает статус, ошибку и ссылку на публикацию импортированной карусели", () => {
    const base: GeneratedItem = {
      id: "11111111-1111-4111-8111-111111111111",
      kind: "carousel",
      model: "carousel-import",
      prompt: "Готовая карусель",
      params: {
        carousel: JSON.stringify(doc),
        imported_carousel: true,
        imported_slide_urls: ["a", "b"],
        mediaplan_at: "2027-01-05T15:00:00.000Z",
        publish_status: "published",
        publish_platforms: ["instagram"],
        publish_publications: JSON.stringify([
          {
            platform: "instagram",
            accountId: "acc1",
            status: "published",
            platformPostUrl: "https://instagram.com/p/xyz",
          },
        ]),
      },
      status: "ready",
      url: null,
      live: false,
      aspect: "4:5",
      hidden: false,
      createdAt: "2027-01-01T00:00:00.000Z",
    };
    const item = generatedToCalendarItem(base);
    expect(item?.publishStatus).toBe("published");
    expect(item?.publications?.[0]?.postUrl).toBe("https://instagram.com/p/xyz");

    const failed = generatedToCalendarItem({
      ...base,
      params: {
        ...base.params,
        publish_status: "failed",
        publish_error: "Ошибка публикации",
        publish_publications: "[]",
      },
    });
    expect(failed?.publishStatus).toBe("failed");
  });
});
