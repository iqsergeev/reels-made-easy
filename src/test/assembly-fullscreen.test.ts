import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DESKTOP_SCENE, MOBILE_SCENE } from "@/lib/assembly-demo";

describe("public examples use the reviewed assembly demo", () => {
  const index = readFileSync("src/routes/showcase.tsx", "utf8");
  const demo = readFileSync("src/components/landing/AssemblyDemo.tsx", "utf8");

  it("links to the small comparison without mounting the old batch canvas", () => {
    expect(index).toContain('href="/#demo"');
    expect(index).not.toContain("AssemblyDemo");
    expect(index).not.toMatch(/demoHooks|demoNote|900/);
  });

  it("draws the animation without a framed card", () => {
    expect(demo).not.toMatch(/rounded-xl border border-border bg-stage p-2/);
    expect(demo).toContain("assembly-demo-stage");
  });

  it("uses a tall mobile scene so the animation can fill a phone screen", () => {
    expect(MOBILE_SCENE.height).toBeGreaterThan(MOBILE_SCENE.width);
    expect(DESKTOP_SCENE.width).toBeGreaterThan(DESKTOP_SCENE.height);
  });

  it("keeps the in-page and sticky free-start buttons, they are not a duplicate", () => {
    expect(index).toContain("StickyPaymentButton");
    expect(index).toContain("{c.grabMagic}");
  });
});
