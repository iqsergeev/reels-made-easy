import { describe, expect, it } from "vitest";
import { okiCopyText, copyTextToClipboard } from "./oki-copy";

describe("okiCopyText", () => {
  it("убирает служебные метки", () => {
    expect(okiCopyText("Привет [[oki-x:1]]\n\n\n\nдальше")).toBe("Привет\n\nдальше");
  });
  it("пустой текст", () => {
    expect(okiCopyText("")).toBe("");
    expect(okiCopyText(null)).toBe("");
    expect(okiCopyText("  [[oki-a]] ")).toBe("");
  });
});

describe("copyTextToClipboard", () => {
  it("не копирует пустое", async () => {
    expect(await copyTextToClipboard("")).toBe(false);
  });
});
