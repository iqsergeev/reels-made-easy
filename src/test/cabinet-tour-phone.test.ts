import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LANDING_SLIDER_VERSION, landingSliderSrc } from "@/lib/landing-slider";

describe("cabinet tour phone mockup cannot collapse", () => {
  const src = readFileSync("src/components/landing/CabinetTour.tsx", "utf8");

  it("gives the phone a definite min width and a viewport-based width, not only an auto grid column", () => {
    expect(src).toContain('data-testid="tour-phone"');
    expect(src).toContain("minmax(0,40%)");
    expect(src).toContain("w-[min(100cqw,50cqh)]");
    expect(src).toContain("[container-type:size]");
    expect(src).toContain("grid-rows-[auto_minmax(10rem,1fr)]");
  });
});

describe("cabinet tour shots use a cache-busting version", () => {
  it("points the phone screenshots at ?v= on the slider URL", () => {
    const src = readFileSync("src/components/landing/CabinetTour.tsx", "utf8");
    expect(src).toContain("landingSliderSrc(landingSliderShotForLang(shot, lang))");
  });

  it("adds the version query so old «Хитрые Reels.» screenshots are not reused", () => {
    expect(LANDING_SLIDER_VERSION).toMatch(/^\d+$/);
    expect(landingSliderSrc("chat")).toBe(`/landing-slider/chat.webp?v=${LANDING_SLIDER_VERSION}`);
  });
});

describe("блок «Весь кабинет» помещается между шапкой и нижней кнопкой", () => {
  it("высота = экран минус шапка, снизу отступ под кнопку, py-4 не перебивает отступы", () => {
    const src = readFileSync("src/components/landing/CabinetTour.tsx", "utf8");
    expect(src).toContain("h-[calc(100svh-var(--landing-header-height))]");
    expect(src).toContain("pb-[calc(var(--landing-cta-height)+0.5rem)]");
    expect(src).not.toMatch(/px-5 py-3/);
  });

  it("телефон не шире 40% блока, чтобы вкладки и заголовок не сжимались", () => {
    const src = readFileSync("src/components/landing/CabinetTour.tsx", "utf8");
    expect(src).toContain("minmax(0,40%)");
  });
});

describe("английский мокап слайда «База знаний о тебе»", () => {
  it("в EN берётся unpack-en, в RU - unpack", async () => {
    const { landingSliderShotForLang } = await import("@/lib/landing-slider");
    expect(landingSliderShotForLang("unpack", "en")).toBe("unpack-en");
    expect(landingSliderShotForLang("unpack", "ru")).toBe("unpack");
    expect(landingSliderShotForLang("chat", "en")).toBe("chat");
  });
});
