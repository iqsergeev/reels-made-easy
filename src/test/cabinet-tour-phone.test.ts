import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LANDING_SLIDER_VERSION, landingSliderSrc } from "@/lib/landing-slider";

describe("cabinet tour phone mockup cannot collapse", () => {
  const src = readFileSync("src/components/landing/CabinetTour.tsx", "utf8");

  it("gives the phone a definite min width and a viewport-based width, not only an auto grid column", () => {
    expect(src).toContain('data-testid="tour-phone"');
    expect(src).toContain("md:min-w-[8rem]");
    expect(src).toContain("max(8rem,");
    expect(src).toMatch(
      /100svh-var\(--landing-header-height\)-var\(--landing-cta-height\)-2rem/,
    );
    expect(src).toContain("grid-rows-[auto_auto_auto_minmax(12rem,1fr)]");
  });
});

describe("cabinet tour shots use a cache-busting version", () => {
  it("points the phone screenshots at ?v= on the slider URL", () => {
    const src = readFileSync("src/components/landing/CabinetTour.tsx", "utf8");
    expect(src).toContain("landingSliderSrc(shot)");
  });

  it("adds the version query so old «Хитрые Reels.» screenshots are not reused", () => {
    expect(LANDING_SLIDER_VERSION).toMatch(/^\d+$/);
    expect(landingSliderSrc("chat")).toBe(`/landing-slider/chat.webp?v=${LANDING_SLIDER_VERSION}`);
  });
});
