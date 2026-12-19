import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PodlozhkaPreview } from "@/components/cabinet/PodlozhkaPreview";
import { TextStyleControls } from "@/components/cabinet/TextStyleControls";
import { layoutScenarioPreview } from "@/lib/scenario-overlay-layout";
import { draftFromRow, type WorkshopDraftRow } from "@/lib/workshop-drafts";
import {
  DEFAULT_TEXT_ALIGN,
  PLATE_ALPHA,
  TEXT_STYLE_IN_FINAL_VIDEO,
  defaultTextStyle,
  isDefaultTextStyle,
  parseTextStyle,
  plateColor,
  plateX,
  renderSpec,
  resolveTextStyle,
  serializeTextStyle,
  textGlow,
  textStyleColumn,
  textStyleSchema,
} from "@/lib/text-style";

afterEach(cleanup);

const LABELS = {
  title: "Вид текста",
  backgroundAria: "Фон текста",
  alignAria: "Выравнивание текста",
  background: { none: "Без фона", semi: "Полупрозрачная плашка", solid: "Плотная плашка" },
  align: { left: "Слева", center: "По центру", right: "Справа" },
  pendingNote: "Выбор сохранится вместе с роликом.",
};

describe("text style: rules and persistence mapping", () => {
  it("defaults equal today's look: solid plate, simple centered, scenario at the worker's column side", () => {
    expect(defaultTextStyle("simple")).toEqual({ background: "solid", align: "center" });
    expect(defaultTextStyle("scenario")).toEqual({
      background: "solid",
      align: DEFAULT_TEXT_ALIGN.scenario,
    });
    expect(DEFAULT_TEXT_ALIGN.scenario).toBe("left");
    expect(resolveTextStyle(null, "simple")).toEqual(defaultTextStyle("simple"));
    expect(resolveTextStyle(undefined, "scenario")).toEqual(defaultTextStyle("scenario"));
  });

  it("parseTextStyle drops junk and keeps valid fields only", () => {
    expect(parseTextStyle(null)).toBeNull();
    expect(parseTextStyle([])).toBeNull();
    expect(parseTextStyle({ background: "purple", align: "top" })).toBeNull();
    expect(parseTextStyle({ background: "semi", color: "#f00", stroke: 3 })).toEqual({
      background: "semi",
    });
    expect(parseTextStyle({ background: "none", align: "right" })).toEqual({
      background: "none",
      align: "right",
    });
  });

  it("partial choice is completed from today's look for the mode", () => {
    expect(resolveTextStyle({ background: "none" }, "scenario")).toEqual({
      background: "none",
      align: "left",
    });
    expect(resolveTextStyle({ align: "right" }, "simple")).toEqual({
      background: "solid",
      align: "right",
    });
  });

  it("serialize stores null while the choice equals today's look (existing reels do not change)", () => {
    expect(serializeTextStyle(null, "simple")).toBeNull();
    expect(serializeTextStyle({ background: "solid", align: "center" }, "simple")).toBeNull();
    expect(serializeTextStyle({ background: "solid", align: "left" }, "scenario")).toBeNull();
    expect(isDefaultTextStyle({ background: "solid", align: "center" }, "scenario")).toBe(false);
    expect(serializeTextStyle({ background: "semi" }, "simple")).toEqual({
      background: "semi",
      align: "center",
    });
    expect(serializeTextStyle({ align: "center" }, "scenario")).toEqual({
      background: "solid",
      align: "center",
    });
  });

  it("insert column is present only for a changed choice", () => {
    expect(textStyleColumn(undefined, "simple")).toEqual({});
    expect(textStyleColumn({ background: "none", align: "left" }, "simple")).toEqual({
      text_style: { background: "none", align: "left" },
    });
  });

  it("request schema accepts only background and align from the lists (no color, no stroke)", () => {
    expect(textStyleSchema.safeParse({ background: "semi", align: "right" }).success).toBe(true);
    expect(textStyleSchema.safeParse({ background: "semi" }).success).toBe(false);
    expect(
      textStyleSchema.safeParse({ background: "semi", align: "right", color: "#fff" }).success,
    ).toBe(false);
    expect(textStyleSchema.safeParse({ background: "glass", align: "right" }).success).toBe(false);
  });

  it("draft row maps text_style to the draft (null stays empty, junk is dropped)", () => {
    const row: WorkshopDraftRow = {
      id: "1",
      object_path: "u/a.mp4",
      file_name: "a.mp4",
      file_size: 1,
      content_type: "video/mp4",
      hook_text: "x",
      caption: "",
      code_word: "",
      code_word_reward: "",
      status: "draft",
      batch_id: null,
      last_error: null,
      built_at: null,
      created_at: "2026-12-11T00:00:00Z",
    };
    expect(draftFromRow(row).textStyle).toBeNull();
    expect(
      draftFromRow({ ...row, text_style: { background: "none", align: "right" } }).textStyle,
    ).toEqual({
      background: "none",
      align: "right",
    });
    expect(draftFromRow({ ...row, text_style: { background: "x" } }).textStyle).toBeNull();
  });

  it("render spec: what the final-video renderer needs (plate opacity and side)", () => {
    expect(PLATE_ALPHA).toEqual({ none: 0, semi: 0.6, solid: 1, dark: 0.72 });
    expect(renderSpec({ background: "none", align: "right" }, "simple")).toEqual({
      boxAlpha: 0,
      align: "right",
    });
    expect(renderSpec(null, "simple")).toEqual({ boxAlpha: 1, align: "center" });
    expect(renderSpec(null, "scenario")).toEqual({ boxAlpha: 1, align: "left" });
    expect(plateColor("semi")).toBe("rgba(255, 255, 255, 0.6)");
    expect(textGlow("solid", "simple")).toBeUndefined();
    expect(textGlow("none", "simple")).toBeTruthy();
    expect(textGlow("solid", "scenario")).toBeTruthy();
  });

  it("plateX: left and right match the worker's column, center is the frame middle", () => {
    for (const align of ["left", "right"] as const) {
      const placed = layoutScenarioPreview(["Один абзац текста", "Второй абзац"], { align });
      for (const block of placed!.blocks) expect(plateX(block.w, align)).toBe(block.x);
    }
    expect(plateX(400, "center")).toBe(340);
  });
});

describe("text style: preview and controls", () => {
  it("simple preview: default look is unchanged (white solid plate, centered)", () => {
    render(<PodlozhkaPreview text="Хук" mode="simple" testId="p" />);
    const hook = screen.getByTestId("p-hook");
    expect(hook.getAttribute("data-text-bg")).toBe("solid");
    expect(hook.getAttribute("data-text-align")).toBe("center");
    expect(hook.style.backgroundColor).toBe("rgb(255, 255, 255)");
    expect(hook.className).toContain("text-center");
    expect(hook.className).not.toMatch(/violet|purple|yellow/);
    expect(hook.style.textShadow).toBe("");
  });

  it("simple preview follows the choice at once: background and alignment", () => {
    const { rerender } = render(
      <PodlozhkaPreview
        text="Хук"
        mode="simple"
        testId="p"
        textStyle={{ background: "semi", align: "left" }}
      />,
    );
    let hook = screen.getByTestId("p-hook");
    expect(hook.style.backgroundColor).toBe("rgba(255, 255, 255, 0.6)");
    expect(hook.className).toContain("text-left");
    expect(hook.parentElement!.className).toContain("justify-start");
    rerender(
      <PodlozhkaPreview
        text="Хук"
        mode="simple"
        testId="p"
        textStyle={{ background: "none", align: "right" }}
      />,
    );
    hook = screen.getByTestId("p-hook");
    expect(hook.style.backgroundColor).toBe("rgba(255, 255, 255, 0)");
    expect(hook.style.textShadow).not.toBe("");
    expect(hook.className).toContain("text-right");
    expect(hook.parentElement!.className).toContain("justify-end");
  });

  const SCENARIO = "Первый абзац истории.\n\nВторой абзац истории.\n\nТретий абзац.";

  it("scenario preview: default is the worker's left column with solid plates", () => {
    render(<PodlozhkaPreview text={SCENARIO} mode="scenario" />);
    const overlay = screen.getByTestId("workshop-scenario-overlay");
    expect(overlay.getAttribute("data-overlay-align")).toBe("left");
    expect(overlay.getAttribute("data-text-bg")).toBe("solid");
    const plate = overlay.firstElementChild as HTMLElement;
    expect(plate.style.backgroundColor).toBe("rgb(255, 255, 255)");
    expect(plate.style.textAlign).toBe("left");
  });

  it("scenario preview: right, center and background switches change plates", () => {
    const { rerender } = render(
      <PodlozhkaPreview
        text={SCENARIO}
        mode="scenario"
        textStyle={{ background: "semi", align: "right" }}
      />,
    );
    const left = (el: Element) => parseFloat((el as HTMLElement).style.left);
    let overlay = screen.getByTestId("workshop-scenario-overlay");
    const plates = Array.from(overlay.children) as HTMLElement[];
    expect(plates[0]!.style.backgroundColor).toBe("rgba(255, 255, 255, 0.6)");
    expect(plates[0]!.style.textAlign).toBe("right");
    const rightLeft = left(plates[0]!);
    rerender(
      <PodlozhkaPreview
        text={SCENARIO}
        mode="scenario"
        textStyle={{ background: "none", align: "center" }}
      />,
    );
    overlay = screen.getByTestId("workshop-scenario-overlay");
    const centered = Array.from(overlay.children) as HTMLElement[];
    expect(centered[0]!.style.textAlign).toBe("center");
    expect(centered[0]!.style.backgroundColor).toBe("rgba(255, 255, 255, 0)");
    // Плашка по центру: левый край + ширина/2 = середина кадра (50%).
    const w = parseFloat(centered[0]!.style.width);
    expect(left(centered[0]!) + w / 2).toBeCloseTo(50, 0);
    expect(rightLeft).toBeGreaterThan(left(centered[0]!) - 40);
  });

  it("controls: 3-state background and 3 alignments, aria-labels, monochrome active segment, no color or stroke controls", () => {
    const onChange = vi.fn();
    render(<TextStyleControls mode="simple" value={null} onChange={onChange} labels={LABELS} />);
    expect(screen.getByRole("radiogroup", { name: "Фон текста" })).toBeTruthy();
    expect(screen.getByRole("radiogroup", { name: "Выравнивание текста" })).toBeTruthy();
    expect(screen.getAllByRole("radio")).toHaveLength(7);
    expect(screen.getByRole("radio", { name: "Плотная плашка" }).getAttribute("aria-checked")).toBe(
      "true",
    );
    expect(screen.getByRole("radio", { name: "По центру" }).getAttribute("aria-checked")).toBe(
      "true",
    );
    expect(screen.getByRole("radio", { name: "Плотная плашка" }).className).toContain(
      "bg-foreground",
    );
    expect(screen.getByTestId("workshop-text-style").textContent).not.toMatch(
      /цвет|обводк|color|stroke/i,
    );
    fireEvent.click(screen.getByRole("radio", { name: "Без фона" }));
    expect(onChange).toHaveBeenLastCalledWith({ background: "none", align: "center" });
    fireEvent.click(screen.getByRole("radio", { name: "Справа" }));
    expect(onChange).toHaveBeenLastCalledWith({ background: "solid", align: "right" });
  });

  it("controls: scenario default alignment is «Слева»; note about the final video only for a changed choice", () => {
    const { rerender } = render(
      <TextStyleControls mode="scenario" value={null} onChange={() => undefined} labels={LABELS} />,
    );
    expect(screen.getByRole("radio", { name: "Слева" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.queryByTestId("workshop-text-style-pending")).toBeNull();
    rerender(
      <TextStyleControls
        mode="scenario"
        value={{ background: "semi", align: "left" }}
        onChange={() => undefined}
        labels={LABELS}
      />,
    );
    // С 1.436 воркер собирает ролик с тем же видом текста: оговорка «в готовом видео прежний вид» не нужна.
    expect(TEXT_STYLE_IN_FINAL_VIDEO).toBe(true);
    expect(screen.queryByTestId("workshop-text-style-pending")).toBeNull();
  });
});
