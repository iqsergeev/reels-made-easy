import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CHANGELOG } from "@/lib/changelog";

describe("landing snap scrolling and sticky CTA", () => {
  const styles = readFileSync("src/styles.css", "utf8");
  const index = readFileSync("src/routes/index.tsx", "utf8");
  const controls = readFileSync("src/components/landing/PageControls.tsx", "utf8");
  const snap = styles.split("html[data-landing]")[1]?.split(".cinematic-hero {")[0] ?? "";
  const hero = styles.split(".cinematic-hero {")[1]?.split(":root[data-theme=\"light\"] .cinematic-hero")[0] ?? "";

  it("uses the same CSS proximity snap as /presentation on the document, not a fixed inner scroller", () => {
    expect(styles).toContain("html[data-landing]");
    expect(snap).toContain("scroll-snap-type: y proximity");
    expect(styles).toContain("scroll-snap-align: start");
    expect(index).toContain('root.setAttribute("data-landing", "")');
    expect(index).toContain("removeAttribute(\"data-landing\")");
    expect(index).not.toMatch(/position:\s*fixed[\s\S]{0,80}xp-deck/);
  });

  it("gives regular sections a 100svh min height with a 100vh fallback and does not clip tall blocks", () => {
    expect(styles).toContain(".cinematic-site > .landing-snap-end");
    expect(snap).toContain("min-height: 100vh");
    expect(snap).toContain("min-height: 100svh");
    expect(snap).not.toContain("max-height");
    // Hero base rule stays on 100svh only: 100vh shifts the page on iOS. Fallback lives in the mobile query.
    expect(hero).toContain("min-height: 100svh");
    expect(hero).not.toContain("min-height: 100vh");
    expect(hero).not.toContain("min-height: 100dvh");
  });

  it("does not reserve space under the hero for the hidden first-screen sticky button", () => {
    expect(hero).toContain("padding-bottom: env(safe-area-inset-bottom, 0px)");
    expect(hero).not.toContain("padding-bottom: var(--landing-cta-height)");
  });

  it("hides the sticky bar by default and watches both main CTAs", () => {
    expect(index).toContain('id="hero-start-button"');
    expect(index).toContain('id="form-payment-button"');
    expect(index).toContain('className="landing-snap-end"');
    expect(controls).toContain('useState(false)');
    expect(controls).toContain("hero-start-button");
    expect(controls).toContain("form-payment-button");
    expect(controls).toContain("IntersectionObserver");
    expect(controls).toContain("sticky-payment-bar is-hidden");
    expect(controls).not.toMatch(/if \(hidden\) return null/);
    expect(styles).toContain(".sticky-payment-bar.is-hidden");
    expect(styles).toContain("transform: translateY(100%)");
  });

  it("adds 1.253 to the cabinet history without mentioning the presentation page", () => {
    expect(CHANGELOG[0]?.version).toBe("1.253");
    const texts = CHANGELOG[0]!.bullets.ru.concat(CHANGELOG[0]!.bullets.en);
    expect(texts.some((line) => /презентац|\/presentation/i.test(line))).toBe(false);
    expect(texts.join(" ")).toMatch(/один экран|one screen/i);
  });
});
