import { describe, expect, it } from "vitest";
import {
  checkOverlayReadability,
  defaultTextLength,
  fitReadableOverlayText,
  normalizeSourceCopy,
  readableCharLimit,
  renderStyleForLength,
  stripForeignCta,
} from "@/lib/overlay-source-copy";
import { resolveOverlayMime, validateOverlayFileBeforeUpload } from "@/lib/overlay-upload-client";
import { chatBackingsMissingFromOverlays } from "@/lib/overlay-chat-sync.server";
import { jpegOrientation } from "@/lib/overlay-photo.server";
import { registerOverlayInbox, sendToOverlayInbox } from "@/lib/overlay-funnel-inbox";

describe("подложки по содержанию исходника", () => {
  it("принимает фото JPG, PNG и HEIC вместе с видео", () => {
    expect(resolveOverlayMime({ name: "IMG_1.HEIC", type: "" })).toBe("image/heic");
    expect(resolveOverlayMime({ name: "a.jpg", type: "image/jpeg" })).toBe("image/jpeg");
    expect(validateOverlayFileBeforeUpload({ name: "a.png", size: 1000, type: "image/png" })).toBeNull();
    expect(validateOverlayFileBeforeUpload({ name: "a.jpg", size: 40 * 1024 * 1024, type: "image/jpeg" })).toContain("30 МБ");
  });

  it("длина текста зависит от длительности ролика", () => {
    expect(defaultTextLength("simple")).toBe("short");
    expect(defaultTextLength("scenario")).toBe("long");
    expect(renderStyleForLength("long")).toBe("scenario");
    expect(readableCharLimit(6, "long")).toBeLessThan(readableCharLimit(13, "long"));
    const long = "Утренний кофе на столе и тишина в комнате. ".repeat(8);
    expect(checkOverlayReadability(long, 6, "long").ok).toBe(false);
    const fitted = fitReadableOverlayText(long, 6, "long");
    expect(checkOverlayReadability(fitted, 6, "long").ok).toBe(true);
  });

  it("убирает чужие призывы и повторы хуков", () => {
    expect(stripForeignCta("Кофе остывает. Подпишись на мой телеграм.", "")).toBe("Кофе остывает.");
    const copy = normalizeSourceCopy(
      { scene: "Чашка кофе", hooks: ["Кофе остывает", "Утро начинается здесь", "Пауза с чашкой"], longText: "Кофе.\n\nПауза.", caption: "Смотри https://x.ru тут." },
      { duration: 13, mode: "simple", request: "", exclude: ["Кофе остывает"] },
    );
    expect(copy?.hooks).toEqual(["Утро начинается здесь", "Пауза с чашкой"]);
    expect(copy?.caption).toBe("Утро начинается здесь");
  });

  it("добавляет в галерею только недостающие видео из чата", () => {
    const out = chatBackingsMissingFromOverlays(
      [{ file_name: "a.mp4", file_size: 10 }, { file_name: "b.mp4", file_size: 20 }, { file_name: "b.mp4", file_size: 20 }],
      [{ file_name: "a.mp4", file_size: 10 }],
    );
    expect(out.map((x) => x.file_name)).toEqual(["b.mp4"]);
  });

  it("читает поворот фото и передаёт вложения в нужную воронку", () => {
    const exif = Buffer.from("ffd8ffe100224578696600004d4d002a00000008000101120003000000010006000000000000", "hex");
    expect(jpegOrientation(exif)).toBe(6);
    expect(jpegOrientation(new Uint8Array([1, 2, 3]))).toBe(1);
    const got: string[] = [];
    const off = registerOverlayInbox("t1", (items) => got.push(items[0]!.name));
    expect(sendToOverlayInbox("t2", [{ chatPath: "u/a", name: "a.jpg" }], "")).toBe(false);
    expect(sendToOverlayInbox("t1", [{ chatPath: "u/a", name: "a.jpg" }], "")).toBe(true);
    off();
    expect(got).toEqual(["a.jpg"]);
  });
});
