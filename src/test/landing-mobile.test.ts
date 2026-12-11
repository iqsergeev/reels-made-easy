import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CHANGELOG } from "@/lib/changelog";
import { CONTENT } from "@/lib/landing-content";

describe("landing on phones", () => {
  const styles = readFileSync("src/styles.css", "utf8");
  const index = readFileSync("src/routes/index.tsx", "utf8");
  const slides = readFileSync("src/components/landing/LandingSlides.tsx", "utf8");
  const mobile = styles.split("/* Лендинг на телефоне: один блок - один экран")[1]?.split("/* Галерея на компьютере")[0] ?? "";

  it("shows the OKI title and the content assistant subtitle on the first screen, in both languages", () => {
    expect(CONTENT.ru.heroTitle).toBe("OKI");
    expect(CONTENT.ru.heroSub).toBe("контент-ассистент");
    expect(CONTENT.en.heroTitle).toBe("OKI");
    expect(CONTENT.en.heroSub).toBe("content assistant");
    expect(index).toContain("{c.heroTitle}");
    expect(index).toContain("{c.heroSub}");
  });

  it("shows no OKI picture in the hero, only the grey glow, and keeps the Autopilot switch and the start button", () => {
    expect(index).not.toContain("oki-hero.webp");
    expect(index).not.toContain("cinematic-hero-scene");
    expect(index).toContain('data-testid="assistant-glow"');
    expect(index).toContain('id="hero-start-button"');
    expect(index).toContain("<HeroAutopilot />");
    expect(styles).not.toContain("cinematic-hero-scene");
  });

  it("does not shrink block content with zoom on phones any more", () => {
    expect(slides).not.toContain("zoom");
    expect(slides).not.toContain("landing-slide-inner");
    expect(styles).not.toContain("landing-slide-inner");
  });

  it("sets phone headings to 28px and body text to 16px", () => {
    expect(mobile).toContain("font-size: 1.75rem");
    expect(mobile).toContain("font-size: 1rem; line-height: 1.35");
  });

  it("fits the tour into one screen under the fixed header on phones and tablets", () => {
    expect(styles).toMatch(/\.cinematic-site > \.cabinet-tour \{[^}]*height: 100svh/);
    expect(styles).toMatch(/\.cabinet-tour \{[^}]*padding-top: calc\(var\(--landing-header-height\) \+ 0\.75rem\)/);
  });

  it("describes the change in the cabinet history", () => {
    const entry = CHANGELOG.find((e) => e.version === "1.374");
    expect(entry).toBeTruthy();
    expect(entry!.bullets.ru.join(" ")).toMatch(/OKI/);
  });
});
