import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("cabinet shell height", () => {
  const src = readFileSync("src/routes/_authenticated/cabinet.tsx", "utf8");

  it("locks the shell to the viewport so the bottom bar and composer stay on screen", () => {
    expect(src).toMatch(
      /className="absolute inset-x-0 top-\[var\(--vvt,0px\)\] flex h-\[var\(--vvh,100dvh\)\] max-h-\[var\(--vvh,100dvh\)\] flex-col overflow-hidden bg-background text-foreground lg:flex-row"/,
    );
    expect(src).toMatch(/className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"/);
    expect(src).not.toMatch(/flex min-h-dvh flex-col/);
  });
});
