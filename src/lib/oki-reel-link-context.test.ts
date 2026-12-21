import { describe, expect, it } from "vitest";
import { extractInstagramReelUrl, reelLinkContext } from "./oki-reel-link-context";

describe("ссылка на Reels в чате OKI", () => {
  it("находит ссылку и отбрасывает параметры", () => {
    expect(extractInstagramReelUrl("Разбор: https://www.instagram.com/reel/DAbc_12-x/?hvrq=1&igsh=x")).toBe("https://www.instagram.com/reel/DAbc_12-x/");
    expect(extractInstagramReelUrl("Сценарий: разбор\nСсылка: instagram.com/reels/XYZ9\nНиша: фитнес")).toBe("https://www.instagram.com/reel/XYZ9/");
    expect(extractInstagramReelUrl("https://instagram.com/p/Post1?x=1")).toBe("https://www.instagram.com/p/Post1/");
    expect(extractInstagramReelUrl("@nick или instagram.com/nick")).toBeNull();
  });
  it("сбой загрузки - тихо null, чат не падает", async () => {
    expect(await reelLinkContext("u", "instagram.com/reel/A1", "ru", async () => ({ ok: false, error: "download_failed" }))).toBeNull();
    expect(await reelLinkContext("u", "instagram.com/reel/A1", "ru", async () => { throw new Error("boom"); })).toBeNull();
    expect(await reelLinkContext("u", "instagram.com/reel/A1", "ru", () => new Promise(() => {}), 20)).toBeNull();
    expect(await reelLinkContext("u", "без ссылки", "ru", async () => { throw new Error("не должен звать"); })).toBeNull();
  });
  it("успех - структурный разбор в контексте", async () => {
    const ctx = await reelLinkContext("u", "https://instagram.com/reel/A1?hvrq=2", "ru", async () => ({
      ok: true,
      result: {
        prompt: "p", adaptedScript: "Новый сценарий", targetModel: "kling-3" as never, recommendedMode: "cinematic", transcript: "Привет всем",
        visionModel: "v", promptModel: "m", source: "embed",
        analysis: { scenes: [{ index: 1, startSec: 0, endSec: 2, shotType: "крупный", cameraMotion: "статика", lighting: "", colorPalette: "", action: "говорит" }], visualStyle: "тёмный", cameraMotion: "", pacing: "быстрый", hook: "Вопрос в лоб", storyArc: "проблема-решение", recommendedMode: "cinematic", hasFace: true, durationSec: 14.6, caption: "Подпись" },
      },
    }));
    expect(ctx).toContain("Хук: Вопрос в лоб");
    expect(ctx).toContain("Расшифровка: Привет всем");
    expect(ctx).toContain("Длительность: 15 с");
    expect(ctx).toContain("Новый сценарий");
  });
});
