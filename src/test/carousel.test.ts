import { describe, expect, it } from "vitest";
import { docFromPlan, fallbackPlan, nextDesign, normalizeDoc, parseDoc, type CarouselAnswers } from "@/lib/carousel";
import { PALETTES, canMoveSlide, insertPlanSlide, insertSlideAfter, movePlanSlide, moveSlide, removePlanSlide, removeSlideAt } from "@/lib/carousel";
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


  it("дефолтная палитра night строго монохромная без зелёного акцента", () => {
    expect(PALETTES.night.accent.toLowerCase()).not.toBe("#34d399");
    expect(PALETTES.night.accent.toLowerCase()).toBe("#f4f4f5");
  });

  it("добавление, удаление и перестановка слайдов сохраняют обложку первой и CTA последним", () => {
    const plan = fallbackPlan({
      topic: "Велошлем",
      angle: "checklist",
      slidesCount: 4,
      showUsername: false,
      username: "",
      showNumbers: true,
      ctaLast: true,
      notes: "",
    });
    const doc = docFromPlan(
      { topic: "Велошлем", angle: "checklist", slidesCount: 4, showUsername: false, username: "", showNumbers: true, ctaLast: true, notes: "" },
      plan,
      { palette: "night", font: "inter", preset: "editorial" },
    );
    expect(doc.slides).toHaveLength(4);
    expect(canMoveSlide(doc.slides, 0, 1)).toBe(false);
    expect(canMoveSlide(doc.slides, 3, 2)).toBe(false);
    expect(canMoveSlide(doc.slides, 1, 2)).toBe(true);

    const moved = moveSlide(doc.slides, 1, 2);
    expect(moved.activeIndex).toBe(2);
    expect(moved.slides[2]?.title).toBe(doc.slides[1]?.title);

    const added = insertSlideAfter(moved.slides, 3);
    expect(added).not.toBeNull();
    expect(added!.slides).toHaveLength(5);
    expect(added!.activeIndex).toBe(3);
    expect(added!.slides[4]?.cta).toBeTruthy();

    const removed = removeSlideAt(added!.slides, 2);
    expect(removed).not.toBeNull();
    expect(removed!.slides).toHaveLength(4);
    expect(removeSlideAt([added!.slides[0]!], 0)).toBeNull();

    const planAdded = insertPlanSlide(plan.slides);
    expect(planAdded).toHaveLength(5);
    const planMoved = movePlanSlide(planAdded!, 1, 2);
    expect(planMoved[2]?.title).toBe(planAdded![1]?.title);
    expect(movePlanSlide(planAdded!, 0, 1)[0]?.title).toBe(planAdded![0]?.title);
    const planRemoved = removePlanSlide(planMoved, 2);
    expect(planRemoved).toHaveLength(4);
  });
});
