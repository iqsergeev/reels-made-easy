import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CHANGELOG } from "@/lib/changelog";

// 1.455: прокрутка главной без рывков - тяжёлые и бесконечные эффекты работают только на экране.
describe("landing scroll smoothness", () => {
  const styles = readFileSync("src/styles.css", "utf8");
  const index = readFileSync("src/routes/showcase.tsx", "utf8");
  const face = readFileSync("src/components/landing/OkiLandingFace.tsx", "utf8");
  const assembly = readFileSync("src/components/landing/AssemblyDemo.tsx", "utf8");
  const controls = readFileSync("src/components/landing/PageControls.tsx", "utf8");

  it("pauses the OKI face wave and resets the loop when the block is off screen", () => {
    expect(face).toContain('data-visible={visible ? "true" : "false"}');
    expect(face).toContain("if (!visible && step !== 0) setStep(0)");
    expect(styles).toContain('.oki-landing-face[data-visible="false"] * { animation-play-state: paused !important; }');
  });

  it("keeps the OKI stage as its own paint area", () => {
    expect(styles).toContain(".oki-stage-mobile, .oki-stage-desktop { contain: layout paint; }");
  });

  it("draws the assembly canvas only while the block is on screen, without a margin around it", () => {
    expect(assembly).toContain('{ threshold: 0, rootMargin: "0px" }');
    expect(assembly).not.toContain("120px 0px");
  });

  it("pauses the endless gallery animations off screen", () => {
    expect(index).toContain('gallery.setAttribute("data-offscreen", "")');
    expect(styles).toContain('[data-landing-slide="gallery"][data-offscreen] *');
  });

  it("keeps blur off the fixed layers that sit over the scrolling page", () => {
    const header = index.split("<header")[1]?.split(">")[0] ?? "";
    expect(header).not.toContain("backdrop-blur");
    expect(controls).not.toContain("backdrop-blur");
    const dots = styles.split(".landing-dots {")[1]?.split("}")[0] ?? "";
    expect(dots).not.toContain("backdrop-filter");
  });

  it("keeps the scroll snap on the document", () => {
    expect(styles).toContain("scroll-snap-type: y proximity");
  });

  it("has a 1.455 changelog entry with at most 3 bullets and no long dash", () => {
    const entry = CHANGELOG.find((e) => e.version === "1.455");
    expect(entry).toBeTruthy();
    for (const lang of ["ru", "en"] as const) {
      expect(entry!.bullets[lang].length).toBeLessThanOrEqual(3);
      for (const line of entry!.bullets[lang]) expect(line).not.toMatch(/\u2014/);
    }
  });
});
