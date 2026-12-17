import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CHANGELOG } from "@/lib/changelog";

describe("native scrolling on public pages and sticky CTA", () => {
  const styles = readFileSync("src/styles.css", "utf8");
  const index = readFileSync("src/routes/index.tsx", "utf8");
  const showcase = readFileSync("src/routes/showcase.tsx", "utf8");
  const shell = readFileSync("src/components/landing/site/Site.tsx", "utf8");
  const siteCss = readFileSync("src/components/landing/site/site.css", "utf8");
  const demo = readFileSync("src/components/landing/site/ReelDemo.tsx", "utf8");
  const controls = readFileSync("src/components/landing/PageControls.tsx", "utf8");
  const hero =
    styles.split(".cinematic-hero {")[1]?.split(':root[data-theme="light"] .cinematic-hero')[0] ??
    "";

  it("never enables scroll snap, page-key interception or side indicators in the public routes", () => {
    for (const source of [index, showcase, shell]) {
      expect(source).not.toMatch(
        /LandingSlides|slideNav|landing-dots|setAttribute\(["']data-landing["']/,
      );
    }
    expect(siteCss).not.toMatch(/scroll-snap-|\.landing-dots/);
  });

  it("keeps anchors focusable without targeting normal Tab navigation", () => {
    expect(showcase).toContain('href="/#demo"');
    expect(shell).toContain('href="/#formats"');
    expect(shell).toMatch(/id="formats"\s+tabIndex=\{-1\}/);
    expect(demo).toMatch(/id="demo"\s+tabIndex=\{-1\}/);
    expect(siteCss).toContain("scroll-margin-top:");
  });

  it("does not reserve space under the hero for the hidden first-screen sticky button", () => {
    expect(hero).toContain("padding-bottom: env(safe-area-inset-bottom, 0px)");
    expect(hero).not.toContain("padding-bottom: var(--landing-cta-height)");
    expect(hero).toContain("min-height: 100svh");
    expect(hero).not.toContain("min-height: 100vh");
    expect(hero).not.toContain("min-height: 100dvh");
  });

  it("hides the sticky bar by default and watches both main CTAs", () => {
    expect(index).toContain('id="hero-start-button"');
    expect(index).toContain('id="form-payment-button"');
    expect(controls).toContain("useState(false)");
    expect(controls).toContain("hero-start-button");
    expect(controls).toContain("form-payment-button");
    expect(controls).toContain("IntersectionObserver");
    expect(controls).toContain("sticky-payment-bar is-hidden");
    expect(controls).not.toMatch(/if \(hidden\) return null/);
    expect(styles).toContain(".sticky-payment-bar.is-hidden");
    expect(styles).toContain("transform: translateY(100%)");
  });

  it("adds 1.263 to the cabinet history without mentioning the presentation page", () => {
    const entry = CHANGELOG.find((e) => e.version === "1.263");
    expect(entry).toBeTruthy();
    const texts = entry!.bullets.ru.concat(entry!.bullets.en);
    expect(texts.some((line) => /презентац|\/presentation/i.test(line))).toBe(false);
    expect(texts.join(" ")).toMatch(/один экран|one screen/i);
  });
});
