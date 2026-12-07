import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CHANGELOG } from "@/lib/changelog";

describe("landing snap scrolling and sticky CTA", () => {
  const styles = readFileSync("src/styles.css", "utf8");
  const index = readFileSync("src/routes/index.tsx", "utf8");
  const controls = readFileSync("src/components/landing/PageControls.tsx", "utf8");
  const snap = styles.split("html[data-landing]")[1]?.split(".cinematic-hero {")[0] ?? "";
  const hero = styles.split(".cinematic-hero {")[1]?.split(":root[data-theme=\"light\"] .cinematic-hero")[0] ?? "";
  const assembly = styles.split(".assembly-screen {")[1]?.split(".assembly-screen .assembly-demo {")[0] ?? "";

  it("uses the same CSS proximity snap as /presentation on the document, not a fixed inner scroller", () => {
    expect(styles).toContain("html[data-landing]");
    expect(snap).toContain("scroll-snap-type: y proximity");
    expect(styles).toContain("scroll-snap-align: start");
    expect(index).toContain('root.setAttribute("data-landing", "")');
    expect(index).toContain("removeAttribute(\"data-landing\")");
    expect(index).not.toMatch(/position:\s*fixed[\s\S]{0,80}xp-deck/);
  });

  it("puts the demo heading inside the assembly screen and keeps that screen to one viewport", () => {
    expect(index).toContain('className="assembly-intro"');
    expect(index).toMatch(/<section className="assembly-screen"[\s\S]*?assembly-intro[\s\S]*?<AssemblyDemo \/>/);
    expect(index).not.toMatch(/<section className="mx-auto max-w-6xl px-5 pb-8 pt-12">[\s\S]*?{c\.demoHeading}/);
    expect(assembly).toContain("min-height: 100svh");
    expect(assembly).toContain("max-height: 100svh");
    expect(assembly).toContain(".assembly-intro");
    expect(assembly).not.toContain("min-height: 100vh");
  });

  it("does not stretch short sections to a full empty screen, and lets the footer follow the final CTA", () => {
    expect(snap).not.toContain("landing-snap-end");
    expect(index).not.toContain("landing-snap-end");
    expect(snap).toContain(".cinematic-site > footer");
    expect(snap).toContain("scroll-snap-align: none");
    expect(snap).toContain(".cinematic-site > #buy");
    expect(snap).toContain("scroll-snap-align: start");
    // No blanket min-height on every section: only designed full-screens fill the viewport.
    const blanket = styles.split(".cinematic-site > section:not(.cinematic-hero):not(.assembly-screen)")[1]?.slice(0, 200) ?? "";
    expect(blanket).not.toContain("min-height: 100svh");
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
