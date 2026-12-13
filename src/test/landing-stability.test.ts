import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CHANGELOG } from "@/lib/changelog";

describe("лендинг не прыгает при прокрутке (1.427)", () => {
  const styles = readFileSync("src/styles.css", "utf8");
  const root = readFileSync("src/routes/__root.tsx", "utf8");
  const media = readFileSync("src/components/landing/LandingMedia.tsx", "utf8");
  const assembly = readFileSync("src/components/landing/AssemblyDemo.tsx", "utf8");
  const oki = readFileSync("src/components/landing/OkiSection.tsx", "utf8");

  it("Inter лежит на своём сервере и грузится заранее, без запросов к Google Fonts", () => {
    expect(root).not.toContain("googleapis");
    expect(root).not.toContain("gstatic");
    expect(root).toContain("/fonts/inter-cyrillic.woff2");
    expect(root).toContain("/fonts/inter-latin.woff2");
    for (const f of ["cyrillic", "cyrillic-ext", "latin", "latin-ext"]) {
      expect(existsSync("public/fonts/inter-" + f + ".woff2")).toBe(true);
      expect(styles).toContain("/fonts/inter-" + f + ".woff2");
    }
  });

  it("запасной шрифт подогнан под Inter, а шрифт не подменяется посреди прокрутки", () => {
    expect(styles).toContain('font-family: "Inter Fallback"');
    expect(styles).toContain("size-adjust: 107.4%");
    expect(styles).toContain("font-display: optional");
    expect(styles).not.toContain("font-display: swap");
    expect(styles).toContain('--font-sans: "Inter", "Inter Fallback"');
  });

  it("фон галереи едет через transform ровно на высоту плитки (цикл без скачка)", () => {
    const pan = styles.split("@keyframes gallery-pan")[1]?.split("\n")[0] ?? "";
    expect(pan).toContain("transform");
    expect(pan).not.toContain("background-position");
    const tile = /background-size: 520px (\d+)px/.exec(styles)?.[1];
    expect(tile).toBeTruthy();
    expect(pan).toContain("-" + tile + "px");
  });

  it("видео играют только рядом с экраном, холст сборки не рисует вне экрана", () => {
    expect(media).toContain("IntersectionObserver");
    expect(media).toContain("video.pause()");
    expect(assembly).toContain("if (!visible) return;");
    expect(assembly).toContain("ResizeObserver");
    expect(assembly).toContain("!scrolling &&");
    expect(assembly).not.toMatch(/const css = canvas\.getBoundingClientRect\(\);\s*const dpr/);
  });

  it("картинка OKI проявляется без рывка, карточки без размытия фона", () => {
    expect(oki).toContain("transition-opacity");
    expect(oki).toContain("translateZ(0)");
    expect(oki).not.toContain("backdrop-blur");
  });

  it("запись в истории обновлений 1.427 стоит первой, без длинного тире", () => {
    const first = CHANGELOG[0]!;
    expect(first.version).toBe("1.427");
    expect(JSON.stringify(first)).not.toContain("\u2014");
  });
});
