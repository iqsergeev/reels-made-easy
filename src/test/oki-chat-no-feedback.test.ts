import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Владелец 20.12.2026: опрос обратной связи в чате OKI не нужен. Опросы в AuthorUnpack и BatchReady остаются.
describe("чат OKI без опроса обратной связи", () => {
  const src = (f: string) => readFileSync(resolve(__dirname, "../components/cabinet", f), "utf8");
  it("AssistantChat не показывает OkiFeedbackCard", () => {
    const chat = src("AssistantChat.tsx");
    expect(chat).not.toContain("OkiFeedbackCard");
    expect(chat).not.toContain("lastVisitedSection");
  });
  it("опросы в AuthorUnpack и BatchReady на месте", () => {
    expect(src("AuthorUnpack.tsx")).toContain('<OkiFeedbackCard key="oki-feedback" className="mt-6" point="unpack" />');
    expect(src("BatchReady.tsx")).toContain('point="reel"');
  });
});
