import { describe, expect, it } from "vitest";
import { ensureQuestionMark } from "@/lib/author-unpack";

describe("уточнение OKI заканчивается «?» (1.358)", () => {
  it("без знака в конце - добавляем «?»", () => {
    expect(ensureQuestionMark("А если совсем по-простому - что именно ты делаешь чаще всего")).toBe(
      "А если совсем по-простому - что именно ты делаешь чаще всего?",
    );
  });
  it("точка в конце - оставляем", () => {
    expect(ensureQuestionMark("Расскажи один конкретный случай.")).toBe("Расскажи один конкретный случай.");
  });
  it("уже «?» или «!» - не трогаем", () => {
    expect(ensureQuestionMark("Кто это был?")).toBe("Кто это был?");
    expect(ensureQuestionMark("Расскажи!")).toBe("Расскажи!");
  });
  it("запятая в конце заменяется на «?»", () => {
    expect(ensureQuestionMark("А что было потом,")).toBe("А что было потом?");
  });
});
