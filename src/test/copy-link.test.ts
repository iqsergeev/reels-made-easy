import { afterEach, describe, expect, it, vi } from "vitest";
import { absoluteUrl, copyTextToClipboard } from "@/lib/copy-link";

describe("copy-link", () => {
  afterEach(() => vi.restoreAllMocks());
  it("makes relative links absolute", () => {
    expect(absoluteUrl("/storage/v1/x.mp4", "https://xreels.one")).toBe("https://xreels.one/storage/v1/x.mp4");
    expect(absoluteUrl("https://a.test/x.mp4", "https://xreels.one")).toBe("https://a.test/x.mp4");
  });
  it("uses Clipboard API", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    expect(await copyTextToClipboard("https://xreels.one/v.mp4")).toBe(true);
    expect(writeText).toHaveBeenCalledWith("https://xreels.one/v.mp4");
  });
  it("falls back to execCommand when Clipboard API fails", async () => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: vi.fn().mockRejectedValue(new Error("no")) }, configurable: true });
    const exec = vi.fn().mockReturnValue(true);
    Object.defineProperty(document, "execCommand", { value: exec, configurable: true });
    expect(await copyTextToClipboard("https://xreels.one/v.mp4")).toBe(true);
    expect(exec).toHaveBeenCalledWith("copy");
  });
});
