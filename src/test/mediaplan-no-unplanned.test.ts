import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("«Медиаплан» без блока «Ещё не в плане»", () => {
  it("AutopostCalendar не рендерит UnplannedReels", () => {
    const src = readFileSync("src/components/cabinet/AutopostCalendar.tsx", "utf8");
    expect(src).not.toMatch(/<UnplannedReels/);
  });
});
