import { describe, expect, it } from "vitest";
import { CONTENT_MODELS, DEFAULT_MODEL_ID, contentModel, hasFrameRefConflict, isMultiSlot, maxSlotItems, defaultSettings, estimateCost, filterModels, billedVideoRefs } from "@/lib/content-models";
import { ru } from "@/lib/cabinet-i18n/ru";

describe("«Мой контент»: каталог моделей", () => {
  it("порядок как в образце, по умолчанию Muse Video 2.0, 9:16, 720p, 6 с", () => {
    expect(CONTENT_MODELS.map((m) => m.name)).toEqual([
      "GPT Image 2", "Nano Banana 2 Lite", "Nano Banana 2", "Nano Banana Pro", "Muse Image 2.0",
      "Muse Video 2.0", "HappyWan", "HappyWan Prime", "Seedance 2.0 Mini", "Seedance 2.0 Fast", "Seedance 2.0 Pro", "Seedance 2.5", "Google Omni Flash", "Seedance 2.6",
      "Kling Avatar", "HeyGen Avatar",
    ]);
    const m = contentModel(DEFAULT_MODEL_ID);
    expect(m.name).toBe("Muse Video 2.0");
    expect(defaultSettings(m)).toMatchObject({ aspect: "9:16", videoQuality: "720p", duration: 6, sound: true });
    expect(contentModel("heygen-avatar").later).toBe(true);
  });

  it("цена генерации совпадает 1 к 1 с ценой провайдера в кредитах", () => {
    const s = (id: string, patch = {}) => estimateCost(contentModel(id), { ...defaultSettings(contentModel(id)), ...patch });
    // Картинки
    expect(s("nano-banana-2-lite")).toBe(4);
    expect(s("nano-banana-2")).toBe(8);
    expect(s("nano-banana-2", { size: "2K" })).toBe(12);
    expect(s("nano-banana-2", { size: "4K" })).toBe(18);
    expect(s("nano-banana-pro")).toBe(18);
    expect(s("nano-banana-pro", { size: "2K" })).toBe(18);
    expect(s("nano-banana-pro", { size: "4K" })).toBe(24);
    expect(s("gpt-image-2")).toBe(6);
    expect(s("gpt-image-2", { size: "2K", aspect: "9:16" })).toBe(10);
    expect(s("gpt-image-2", { size: "2K", aspect: "4:5" })).toBe(6); // 2K в 4:5 делается в 1K
    expect(s("gpt-image-2", { size: "4K" })).toBe(16);
    expect(s("nano-banana-2", { count: 3 })).toBe(24);
    // Видео: цена за секунду x длительность, дробный итог вверх
    expect(s("muse-video-2", { duration: 6 })).toBe(36);
    expect(s("muse-video-2", { duration: 30, sound: false })).toBe(180);
    expect(s("happywan", { duration: 10, videoQuality: "480p" })).toBe(100);
    expect(s("happywan", { duration: 10, videoQuality: "720p" })).toBe(200);
    expect(s("happywan", { duration: 10, videoQuality: "1080p" })).toBe(400);
    expect(s("happywan-prime", { duration: 10, videoQuality: "480p" })).toBe(136);
    expect(s("happywan-prime", { duration: 10, videoQuality: "720p" })).toBe(280);
    expect(s("happywan-prime", { duration: 10, videoQuality: "1080p" })).toBe(560);
    expect(s("happywan-prime", { duration: 10, videoQuality: "4K" })).toBe(1020);
    expect(s("seedance-2-mini", { duration: 5 })).toBe(41);
    expect(s("seedance-2-mini", { duration: 6 })).toBe(50); // 49.2 -> 50
    expect(s("seedance-2-fast", { duration: 5 })).toBe(124);
    expect(s("seedance-2-pro", { duration: 5 })).toBe(205);
    expect(s("seedance-2-pro", { duration: 5, videoQuality: "1080p" })).toBe(510);
    expect(s("seedance-2-pro", { duration: 5, videoQuality: "4K" })).toBe(1040);
    expect(s("seedance-2-5", { duration: 5 })).toBe(315);
    expect(s("seedance-2-5", { duration: 5, videoQuality: "1080p" })).toBe(790);
    expect(s("google-omni-flash", { duration: 5 })).toBe(45);
    expect(s("seedance-2-6", { duration: 6 })).toBe(399);
    expect(s("seedance-2-6", { duration: 6, videoQuality: "1080p" })).toBe(1005);
    expect(s("seedance-2-6", { duration: 6, videoQuality: "4K" })).toBe(1602);
    // Звук не меняет цену провайдера
    expect(s("seedance-2-6", { duration: 6, sound: false })).toBe(399);
    // Аватар: за секунду речи
    expect(s("kling-avatar", { speechSeconds: 10 })).toBe(101);
    expect(s("kling-avatar")).toBe(303);
  });

  it("поиск по названию и описанию, у каждой модели есть описание", () => {
    const d = (id: string) => ru.myContent.modelDesc[id] ?? "";
    for (const m of CONTENT_MODELS) expect(d(m.id)).not.toBe("");
    expect(filterModels("", "video", d)).toHaveLength(9);
    expect(filterModels("портрет", "image", d).map((m) => m.id)).toEqual(["nano-banana-pro", "kling-avatar", "heygen-avatar"]);
  });

  it("filterModels(…, groups) ищет только среди разрешённых групп (1.439)", () => {
    const d = (id: string) => ru.myContent.modelDesc[id] ?? "";
    expect(filterModels("портрет", "image", d, ["image"]).map((m) => m.id)).toEqual(["nano-banana-pro"]);
    expect(filterModels("", "video", d, ["video"]).every((m) => m.group === "video")).toBe(true);
    expect(filterModels("seedance", "video", d, ["image"])).toEqual([]);
    expect(filterModels("avatar", "video", d, ["video"])).toEqual([]);
  });

  it("builtInSound и framesExclusiveWithRefs соответствуют реальным ограничениям моделей", () => {
    expect(contentModel("muse-video-2").builtInSound).toBe(true);
    expect(contentModel("google-omni-flash").builtInSound).toBe(true);
    expect(contentModel("seedance-2-6").builtInSound).toBeUndefined();
    expect(contentModel("happywan").builtInSound).toBeUndefined();

    // Muse Video 2.0 совмещает firstFrame и audioRefs/imageRefs без конфликта
    expect(hasFrameRefConflict(contentModel("muse-video-2"), { firstFrame: ["a"], audioRefs: ["b"] })).toBe(false);
    // HappyWan, Seedance 2.x и Google Omni Flash не совмещают кадры и референсы
    for (const id of ["happywan", "happywan-prime", "seedance-2-mini", "seedance-2-fast", "seedance-2-pro", "seedance-2-5", "seedance-2-6", "google-omni-flash"]) {
      const m = contentModel(id);
      expect(hasFrameRefConflict(m, { firstFrame: ["a"], imageRefs: ["b"] })).toBe(true);
      expect(hasFrameRefConflict(m, { firstFrame: ["a"] })).toBe(false);
      expect(hasFrameRefConflict(m, { imageRefs: ["b"] })).toBe(false);
    }
  });

  it("реальные лимиты мультиреференсов по каждой видео-модели совпадают с API", () => {
    expect(maxSlotItems(contentModel("happywan"), "imageRefs")).toBe(50);
    expect(maxSlotItems(contentModel("happywan"), "videoRefs")).toBe(10);
    expect(maxSlotItems(contentModel("happywan"), "audioRefs")).toBe(10);
    expect(maxSlotItems(contentModel("happywan-prime"), "imageRefs")).toBe(50);
    expect(maxSlotItems(contentModel("seedance-2-6"), "imageRefs")).toBe(30);
    expect(maxSlotItems(contentModel("seedance-2-6"), "videoRefs")).toBe(10);
    expect(maxSlotItems(contentModel("seedance-2-6"), "audioRefs")).toBe(10);
    expect(maxSlotItems(contentModel("seedance-2-5"), "imageRefs")).toBe(30);
    expect(maxSlotItems(contentModel("seedance-2-pro"), "imageRefs")).toBe(9);
    expect(maxSlotItems(contentModel("seedance-2-pro"), "videoRefs")).toBe(3);
    expect(maxSlotItems(contentModel("seedance-2-fast"), "imageRefs")).toBe(9);
    expect(maxSlotItems(contentModel("seedance-2-mini"), "imageRefs")).toBe(9);
    expect(maxSlotItems(contentModel("muse-video-2"), "imageRefs")).toBe(20);
    expect(maxSlotItems(contentModel("muse-video-2"), "videoRefs")).toBe(5);
    expect(maxSlotItems(contentModel("muse-video-2"), "audioRefs")).toBe(5);
    expect(maxSlotItems(contentModel("google-omni-flash"), "imageRefs")).toBe(6);

    expect(isMultiSlot(contentModel("happywan"), "firstFrame")).toBe(false);
    expect(isMultiSlot(contentModel("happywan"), "imageRefs")).toBe(true);
    expect(isMultiSlot(contentModel("happywan"), "videoRefs")).toBe(true);
    expect(isMultiSlot(contentModel("happywan"), "audioRefs")).toBe(true);
  });
});

describe("видео-референсы в стоимости", () => {
  const m = (id: string) => contentModel(id);
  it("HappyWan: вход + выход по цене выходного разрешения", () => {
    const s = { ...defaultSettings(m("happywan")), videoQuality: "720p", duration: 5, inputVideoSeconds: 4 };
    expect(estimateCost(m("happywan"), s)).toBe(180);
  });
  it("HappyWan Prime: вход по отдельной цене входного видео", () => {
    const s = { ...defaultSettings(m("happywan-prime")), videoQuality: "720p", duration: 5, inputVideoSeconds: 4 };
    expect(estimateCost(m("happywan-prime"), s)).toBe(Math.ceil(28 * 5 + 16.8 * 4));
  });
  it("Seedance: цена с видео на входе x (вход + выход)", () => {
    const s = { ...defaultSettings(m("seedance-2-fast")), videoQuality: "720p", duration: 5, inputVideoSeconds: 4 };
    expect(estimateCost(m("seedance-2-fast"), s)).toBe(Math.ceil(15 * 9));
  });
  it("Muse Video 2.0: референсы включены в цену", () => {
    const s = { ...defaultSettings(m("muse-video-2")), videoQuality: "720p", duration: 5, inputVideoSeconds: 4 };
    expect(estimateCost(m("muse-video-2"), s)).toBe(30);
  });
  it("при кадрах референсы не уходят провайдеру и не считаются", () => {
    expect(billedVideoRefs(m("happywan"), { firstFrame: ["a"], videoRefs: ["v"] })).toEqual([]);
    expect(billedVideoRefs(m("seedance-2-fast"), { lastFrame: ["a"], videoRefs: ["v"] })).toEqual(["v"]);
    expect(billedVideoRefs(m("seedance-2-fast"), { firstFrame: ["a"], videoRefs: ["v"] })).toEqual([]);
  });
});
