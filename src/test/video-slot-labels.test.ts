import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("плитки слотов в карточке «Генерация видео» (1.459)", () => {
  const src = readFileSync("src/components/cabinet/VideoStudio.tsx", "utf8");
  it("подпись слота переносится на две строки и не обрезается многоточием", () => {
    const line = src.split("\n").find((l) => l.includes("{c.slots[slot]}"))!;
    expect(line).toBeTruthy();
    expect(line).not.toContain("truncate");
    expect(line).toContain("line-clamp-2");
    expect(line).toContain("text-center");
  });
});
