import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("chat video flow wrap height", () => {
  it("locks the wrap host to the viewport so the composer stays on screen", () => {
    const src = readFileSync("src/components/cabinet/ChatVideoFlow.tsx", "utf8");
    expect(src).toMatch(/p\.wrap \? "flex h-full min-h-0 flex-col overflow-hidden"/);
    expect(src).toMatch(/flex min-h-0 flex-1 flex-col overflow-hidden/);
  });
});
