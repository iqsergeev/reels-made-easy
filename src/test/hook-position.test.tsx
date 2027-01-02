import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { PodlozhkaPreview } from "@/components/cabinet/PodlozhkaPreview";
import { platePlacementCss, plateCenterY, plateHeightPx, wrapPlateLines } from "@/lib/hook-position";
import { parseTextStyle, resolveTextStyle, serializeTextStyle, textStyleSchema } from "@/lib/text-style";
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-expect-error TS7016: worker JS module without typings.
import { wrapHook } from "../../worker/overlay.mjs";
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-expect-error TS7016: worker JS module without typings.
import { fixedHookPlacement } from "../../worker/face-placement.mjs";
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-expect-error TS7016: worker JS module without typings.
import { parseHookStyle, plateDrawStyle, plateTextX } from "../../worker/hook-position.mjs";

const HOOK = "Почему твои рилсы не набирают просмотры, даже когда ты стараешься";

describe("позиция плашки хука: превью = воркер", () => {
  it("перенос строк в превью совпадает с воркером", () => {
    expect(wrapPlateLines(HOOK)).toEqual(String(wrapHook(HOOK)).split("\n"));
  });

  it("координаты: сверху центр на 22%, по центру 50%, снизу низ плашки на границе 1500 px", () => {
    const h = plateHeightPx(3);
    expect(plateCenterY("top", h)).toBe(Math.round(1920 * 0.22));
    expect(plateCenterY("center", h)).toBe(960);
    expect(plateCenterY("bottom", h) + h / 2).toBeCloseTo(1920 - 420, 0);
    expect(platePlacementCss("top")).toEqual({ top: "22%", transform: "translateY(-50%)" });
    expect(platePlacementCss("center")).toEqual({ top: "50%", transform: "translateY(-50%)" });
    expect(parseFloat(platePlacementCss("bottom").bottom ?? "")).toBeCloseTo((420 / 1920) * 100, 5);
  });

  it("воркер ставит плашку в выбранную позицию без обхода лиц", () => {
    const top = fixedHookPlacement({ hook: HOOK, position: "top" });
    const center = fixedHookPlacement({ hook: HOOK, position: "center" });
    const bottom = fixedHookPlacement({ hook: HOOK, position: "bottom" });
    expect(top.position).toBeGreaterThanOrEqual(Math.round(1920 * 0.22));
    expect(top.position).toBeGreaterThanOrEqual(250);
    expect(center.position).toBe(960);
    expect(bottom.position).toBeGreaterThan(1300);
    expect(bottom.position).toBeLessThan(1536);
    expect(top.lines).toEqual(wrapPlateLines(HOOK));
    expect(top.fontsize).toBe(64);
  });

  it("вид плашки воркера как в превью", () => {
    expect(plateDrawStyle("solid")).toMatchObject({ box: 255, boxAlpha: 1, text: 0x11, borderw: 0 });
    expect(plateDrawStyle("semi").boxAlpha).toBe(0.6);
    expect(plateDrawStyle("none").borderw).toBeGreaterThan(0);
    expect(plateTextX("center")).toBe("(w-text_w)/2");
    expect(plateTextX("left")).toBe(String(Math.round(1080 * 0.08) + 24));
    expect(parseHookStyle({ position: "bottom", x: 1 })).toEqual({ position: "bottom" });
    expect(parseHookStyle(null)).toBeNull();
  });

  it("позиция проходит через схему, разбор и сохранение", () => {
    expect(textStyleSchema.parse({ background: "solid", align: "center", position: "top" }).position).toBe("top");
    expect(() => textStyleSchema.parse({ background: "solid", align: "center", position: "middle" })).toThrow();
    expect(parseTextStyle({ position: "bottom" })).toEqual({ position: "bottom" });
    expect(resolveTextStyle(null, "simple").position).toBeUndefined();
    expect(resolveTextStyle({ position: "top" }, "simple").position).toBe("top");
    // Явно выбранная позиция сохраняется, даже если это значение по умолчанию.
    expect(serializeTextStyle({ background: "solid", align: "center", position: "center" }, "simple")).toEqual({
      background: "solid",
      align: "center",
      position: "center",
    });
    expect(serializeTextStyle(null, "simple")).toBeNull();
  });

  it("превью: 3 позиции и текст по строкам воркера", () => {
    for (const position of ["top", "center", "bottom"] as const) {
      const { unmount } = render(
        <PodlozhkaPreview text={HOOK} mode="simple" testId="p" textStyle={{ position }} />,
      );
      expect(screen.getByTestId("p-plate").getAttribute("data-position")).toBe(position);
      expect(screen.getByTestId("p-hook").textContent).toBe(wrapPlateLines(HOOK).join("\n"));
      unmount();
    }
  });
});
