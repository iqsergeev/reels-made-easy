import { describe, expect, it } from "vitest";
import { renderHook } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { useLockDocumentScroll } from "@/hooks/use-lock-document-scroll";

describe("teleprompter scroll lock", () => {
  it("locks and restores document scroll", () => {
    document.body.style.overflow = "auto";
    const { rerender, unmount } = renderHook(({ a }) => useLockDocumentScroll(a), { initialProps: { a: true } });
    expect(document.body.style.overflow).toBe("hidden");
    expect(document.documentElement.style.overflow).toBe("hidden");
    expect(document.body.style.position).toBe("fixed");
    rerender({ a: false });
    expect(document.body.style.overflow).toBe("auto");
    expect(document.body.style.position).toBe("");
    unmount();
  });

  it("prompter stage blocks scroll chaining", () => {
    const src = readFileSync("src/components/cabinet/SpeechReader.tsx", "utf8");
    expect(src).toContain("overscroll-none");
    expect(src).toContain('addEventListener("touchmove"');
    expect(src).toContain("passive: false");
    expect(src).toContain("useLockDocumentScroll(");
  });
});
