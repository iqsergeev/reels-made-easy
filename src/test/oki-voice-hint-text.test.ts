import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { OKI_VOICE_LOCK_HINT_RU, OKI_VOICE_LOCK_HINT_EN } from "@/lib/oki-voice-access";

describe("OKI voice lock hint", () => {
  it("uses the new Russian text", () => {
    expect(OKI_VOICE_LOCK_HINT_RU).toBe("Записывать голосовые можно в платной версии");
    expect(OKI_VOICE_LOCK_HINT_EN).toBe("Voice messages can be recorded in the paid plan");
  });
  it("old text is gone from the mic button", () => {
    const src = readFileSync("src/components/cabinet/ChatMicButton.tsx", "utf8");
    expect(src).not.toContain("говорю с тобой голосом");
    expect(src.match(/Записывать голосовые можно в платной версии/g)?.length).toBe(3);
  });
});
