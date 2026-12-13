import { describe, expect, it } from "vitest";
import { docFromPlan, fallbackPlan, nextDesign, normalizeDoc, parseDoc, type CarouselAnswers } from "@/lib/carousel";
import { crc32, makePdf, makeZip } from "@/lib/carousel-export";

const answers: CarouselAnswers = { topic: "Reels без камеры", angle: "checklist", slidesCount: 7, showUsername: true, username: "@alex", showNumbers: true, ctaLast: true, notes: "" };

describe("карусели", () => {
  it("запасной план: нужное число слайдов, обложка и призыв, без длинного тире", () => {
    const plan = fallbackPlan(answers);
    expect(plan.slides).toHaveLength(7);
    const doc = docFromPlan(answers, plan, { palette: "night", font: "inter" });
    expect(doc.slides[6]!.cta).toBe("Сохранить");
    expect(doc.slides[0]!.cta).toBe("");
    expect(doc.slides.every((s) => s.username === "@alex" && s.showNumber)).toBe(true);
    expect(JSON.stringify(doc)).not.toMatch(/[—–]/);
  });
  it("документ переживает сохранение в строку и чистит мусор", () => {
    const doc = docFromPlan(answers, fallbackPlan(answers), { palette: "ocean", font: "serif" });
    expect(parseDoc(JSON.stringify(doc))).toEqual(doc);
    expect(normalizeDoc({ slides: [] })).toBeNull();
    expect(normalizeDoc({ slides: [{ title: "А — Б", alignV: "x" }], palette: "purple" })!.slides[0]).toMatchObject({ title: "А - Б", alignV: "center" });
    expect(normalizeDoc({ slides: [{ title: "x" }], palette: "purple" })!.palette).toBe("night");
  });
  it("поменять цвета и шрифт - следующее оформление по кругу", () => {
    expect(nextDesign({ palette: "night", font: "inter" })).toEqual({ palette: "ocean", font: "serif" });
    expect(nextDesign({ palette: "graphite", font: "narrow" })).toEqual({ palette: "night", font: "inter" });
  });
  it("zip и pdf собираются", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
    const zip = makeZip([{ name: "a.txt", data: new TextEncoder().encode("hi") }]);
    expect(Array.from(zip.slice(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04]);
    const pdf = new TextDecoder().decode(makePdf([{ data: new Uint8Array([255, 216, 255, 217]), width: 1080, height: 1350 }]));
    expect(pdf.startsWith("%PDF-1.4")).toBe(true);
    expect(pdf).toContain("/Count 1");
    expect(pdf.trim().endsWith("%%EOF")).toBe(true);
  });
});
