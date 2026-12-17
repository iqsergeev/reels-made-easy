import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("landing media keeps its size before files load", () => {
  const index = readFileSync("src/routes/showcase.tsx", "utf8");
  const styles = readFileSync("src/styles.css", "utf8");
  const hero = styles.split(".cinematic-hero {")[1]?.split(":root[data-theme")[0] ?? "";
  const media = readFileSync("src/components/landing/LandingMedia.tsx", "utf8");
  const viewport = readFileSync("src/lib/visual-viewport.ts", "utf8");

  it("reserves a box for every photo and video on the landing page", () => {
    expect(media).toContain("aspectRatio");
    expect(index).toContain("LandingMedia");
    expect(index).toContain('ratio="9/16"');
    expect(index).toContain('ratio="9/18.4"');
    expect(index).toContain('ratio="886/1920"');
    expect(index).toContain("width={540}");
    expect(index).toContain("height={960}");
    expect(index).toContain("width={432}");
    expect(index).toContain("height={884}");
    expect(index).toContain("width={886}");
    expect(index).toContain("height={1920}");
    expect(index).toContain("width={720}");
    expect(index).toContain("height={1280}");
  });

  it("sizes the hero with the stable small viewport height, not the dynamic one", () => {
    expect(hero).toContain("min-height: 100svh");
    expect(hero).not.toContain("min-height: 100dvh");
    expect(hero).not.toContain("min-height: 100vh");
    expect(index).toContain("min-h-svh");
    expect(index).not.toMatch(/cinematic-site min-h-screen/);
  });

  it("still resets scroll only inside the cabinet", () => {
    expect(viewport).toContain("shouldResetWindowScroll");
    expect(viewport).toContain("isCabinetPath");
  });
});
