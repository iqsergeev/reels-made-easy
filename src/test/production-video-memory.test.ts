import { describe, expect, it } from "vitest";
import { videoDraftFromMemory } from "@/lib/production-video-memory";
import { HOOK_TEXT_MAX } from "@/lib/hook-text";

describe("черновики видео из подтверждённых полей", () => {
  it("делает текст, а не инструкцию к другой модели; берёт только тему или предложение", () => {
    const draft = videoDraftFromMemory({ topic: "Керамика", offer: "Курс лепки", audience: "Внутренние заметки" }, "video", "Ролик на 10 секунд", "ru");
    expect(draft?.text).toContain("Ролик на 10 секунд");
    expect(draft?.text).toContain("«Курс лепки»: с чего начать?");
    expect(draft?.text).not.toContain("Внутренние заметки");
    expect(draft?.headlines).toEqual([]);
  });
  it("краткие заголовки для каждой подложки, соблюдают лимит и различаются", () => {
    const draft = videoDraftFromMemory({ topic: "Рисование по ткани — " + "очень ".repeat(100) }, "hook", "", "ru", 3);
    expect(new Set(draft?.headlines).size).toBe(3);
    expect(draft?.headlines.every((text) => text.length <= HOOK_TEXT_MAX && !text.includes("—"))).toBe(true);
  });
  it("без подтвержденной темы или продукта не выдумывает текст", () => {
    expect(videoDraftFromMemory({ tone: "A casual tone" }, "video", "", "en")).toBeNull();
  });
});
