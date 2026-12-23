import { describe, expect, it } from "vitest";
import { CONTENT_MODELS, DEFAULT_MODEL_ID, contentModel, hasFrameRefConflict, isMultiSlot, maxSlotItems, defaultSettings, estimateCost, filterModels } from "@/lib/content-models";
import { ru } from "@/lib/cabinet-i18n/ru";

describe("«Мой контент»: каталог моделей", () => {
  it("порядок как в образце, по умолчанию Muse Video 2.0, 9:16, 720p, 6 с", () => {
    expect(CONTENT_MODELS.map((m) => m.name)).toEqual([
      "GPT Image 2", "Nano Banana 2 Lite", "Nano Banana 2", "Nano Banana Pro",
      "Muse Video 2.0", "HappyWan", "HappyWan Prime", "Seedance 2.0 Mini", "Seedance 2.0 Fast", "Seedance 2.0 Pro", "Seedance 2.5", "Google Omni Flash", "Seedance 2.6",
      "Kling Avatar", "HeyGen Avatar",
    ]);
    const m = contentModel(DEFAULT_MODEL_ID);
    expect(m.name).toBe("Muse Video 2.0");
    expect(defaultSettings(m)).toMatchObject({ aspect: "9:16", videoQuality: "720p", duration: 6, sound: true });
    expect(contentModel("heygen-avatar").later).toBe(true);
  });

  it("оценка цены совпадает с опорными точками", () => {
    const s = (id: string, patch = {}) => estimateCost(contentModel(id), { ...defaultSettings(contentModel(id)), ...patch });
    expect(s("nano-banana-2")).toBe(5);
    expect(s("nano-banana-pro", { size: "2K" })).toBe(17);
    expect(s("gpt-image-2")).toBe(20);
    expect(s("seedance-2-pro")).toBe(115); // 1.443: по умолчанию 6 с
    expect(s("google-omni-flash")).toBe(77);
    expect(s("heygen-avatar")).toBe(32);
    expect(s("happywan", { duration: 10, videoQuality: "480p" })).toBe(80);
    expect(s("happywan", { duration: 10, videoQuality: "720p" })).toBe(160);
    expect(s("happywan", { duration: 10, videoQuality: "1080p" })).toBe(320);
    expect(s("happywan-prime", { duration: 10, videoQuality: "720p" })).toBe(224);
    expect(s("happywan-prime", { duration: 10, videoQuality: "4K" })).toBe(896);
    expect(s("muse-video-2", { duration: 6, videoQuality: "720p" })).toBe(29);
    expect(s("muse-video-2", { duration: 10, videoQuality: "720p", sound: false })).toBe(48);
    expect(s("muse-video-2", { duration: 30, videoQuality: "720p" })).toBe(144);
    expect(s("seedance-2-6", { duration: 6, videoQuality: "720p" })).toBe(149);
    expect(s("seedance-2-6", { duration: 6, videoQuality: "4K" })).toBe(446);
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
