import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DESKTOP_SCENE, MOBILE_SCENE } from "@/lib/assembly-demo";

describe("landing assembly block is fullscreen", () => {
  const index = readFileSync("src/routes/index.tsx", "utf8");
  const styles = readFileSync("src/styles.css", "utf8");
  const demo = readFileSync("src/components/landing/AssemblyDemo.tsx", "utf8");
  const screen = styles.split(".assembly-screen {")[1]?.split(".assembly-screen .assembly-demo {")[0] ?? "";

  it("gives the assembly block its own full-viewport section without side padding", () => {
    expect(index).toContain('data-assembly-screen="1"');
    expect(index).toContain('className="assembly-screen"');
    expect(index).toMatch(/<section className="assembly-screen"[\s\S]*?<AssemblyDemo \/>/);
    expect(screen).toContain("min-height: 100svh");
    expect(screen).not.toContain("100dvh");
    expect(screen).not.toContain("100vh");
    expect(screen).toContain("padding-top: var(--landing-header-height)");
    expect(screen).toContain("padding-bottom: var(--landing-cta-height)");
    expect(screen).toContain("overflow-x: hidden");
    expect(screen).not.toMatch(/padding-left|padding-right/);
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
