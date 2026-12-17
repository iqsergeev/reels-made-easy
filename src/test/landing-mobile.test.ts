import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CHANGELOG } from "@/lib/changelog";
import { CONTENT } from "@/lib/landing-content";

describe("landing on phones", () => {
  const styles = readFileSync("src/styles.css", "utf8");
  const index = readFileSync("src/routes/index.tsx", "utf8");
  const slides = readFileSync("src/components/landing/LandingSlides.tsx", "utf8");
  const mobile = styles.split("/* Лендинг на телефоне: один блок - один экран")[1]?.split("/* Галерея на компьютере")[0] ?? "";

  it("leads with the selected phone-video promise in both languages", () => {
    expect(CONTENT.ru.heroTitle).toBe("Собери Reels из видео, которые уже есть у тебя в телефоне");
    expect(CONTENT.en.heroTitle).toBe("Turn the videos on your phone into Reels");
    expect(CONTENT.ru.heroSub).toContain("в одном окне");
    expect(CONTENT.en.heroSub).toContain("in one place");
    expect(index).toContain("{c.heroTitle}");
    expect(index).toContain("{c.heroSub}");
  });

  it("puts the visual result and a single start action above the fold instead of a static chat", () => {
    expect(index).not.toContain("oki-hero.webp");
    expect(index).not.toContain("cinematic-hero-scene");
    expect(index).toContain('id="hero-start-button"');
    expect(index).toContain("ReelDemo");
    expect(index).not.toContain("HeroAutopilot");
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
