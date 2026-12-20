import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("экран «Видео с нейросетями» без карточки генерации", () => {
  const src = readFileSync("src/components/cabinet/VideoStudio.tsx", "utf8");
  it("не рисует карточку, кнопку «Новый чат» и текст про проверку карточки", () => {
    expect(src).not.toContain("video-card");
    expect(src).not.toContain("video-new-chat");
    expect(src).not.toContain("Проверь карточку");
  });
});
