import { describe, expect, it } from "vitest";
import fs from "fs";
import { ru } from "@/lib/cabinet-i18n/ru";
import { en } from "@/lib/cabinet-i18n/en";

// Поле чата на телефоне 360 - около 178 px при шрифте 16 px: это примерно 18 знаков,
// с запасом на системный шрифт iPhone держим подсказки не длиннее 16 знаков.
const MAX = 16;

describe("chat composer placeholders fit on one line on a phone", () => {
  for (const [lang, d] of [["ru", ru], ["en", en]] as const) {
    it(lang, () => {
      const c = d.onboardingChat;
      expect(d.chatFlow.writeToChat).toBe(c.placeholder);
      for (const p of [c.placeholder, c.linksPlaceholder, c.refinePlaceholder, d.chatFlow.writeToChat]) {
        expect(p.length, p).toBeLessThanOrEqual(MAX);
        expect(p).not.toMatch(/—|–/);
      }
    });
  }

  it("the placeholder never wraps: one line with an ellipsis as a fallback", () => {
    for (const f of ["src/components/cabinet/OnboardingChat.tsx", "src/components/cabinet/CabinetBottomBar.tsx"]) {
      const src = fs.readFileSync(f, "utf8");
      expect(src, f).toContain("placeholder:whitespace-nowrap");
      expect(src, f).toContain("placeholder:text-ellipsis");
      expect(src, f).toContain("placeholder:overflow-hidden");
    }
  });
});
