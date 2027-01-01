import { describe, expect, it } from "vitest";
import {
  DIRECTOR_PRESET_IDS,
  detectDirectorNiche,
  detectUserCompositionCommand,
  directorBreakdownInstruction,
  directorVideoMotionLine,
  hasFixedReferenceComposition,
  planDirectorComposition,
} from "@/lib/director-composition";

describe("режиссёрский слой раскадровки", () => {
  it("содержит 6 приёмов композиции", () => {
    expect(DIRECTOR_PRESET_IDS).toHaveLength(6);
  });

  it("при выключенном флаге ничего не добавляет", () => {
    const plan = planDirectorComposition({ enabled: false, script: "Риелтор показывает квартиру", framesCount: 12 });
    expect(plan.applied).toBe(false);
    expect(plan.reason).toBe("off");
    expect(directorBreakdownInstruction(plan)).toBe("");
    expect(directorVideoMotionLine(plan)).toBe("");
  });

  it("определяет нишу по профилю и сценарию", () => {
    expect(detectDirectorNiche("подбор квартир в новостройках")).toBe("real_estate");
    expect(detectDirectorNiche(null, "Мастер автосервиса меняет колодки")).toBe("auto_service");
    expect(detectDirectorNiche("маникюрный салон")).toBe("beauty");
    expect(detectDirectorNiche("кофейня у дома")).toBe("food_service");
    expect(detectDirectorNiche("сетевой бизнес")).toBe("mlm_network");
    expect(detectDirectorNiche("что-то своё")).toBe("general");
  });

  it("выбирает приём по нише, цели и номеру кадра без повтора у соседей", () => {
    const plan = planDirectorComposition({
      enabled: true,
      script: "История о том, как семья выбирает квартиру",
      nicheText: "риелтор",
      framesCount: 12,
    });
    expect(plan.applied).toBe(true);
    expect(plan.reason).toBe("auto");
    expect(plan.niche).toBe("real_estate");
    expect(plan.frames).toHaveLength(12);
    for (let i = 1; i < plan.frames.length; i++) {
      expect(plan.frames[i]!.preset).not.toBe(plan.frames[i - 1]!.preset);
    }
    const text = directorBreakdownInstruction(plan);
    expect(text).toContain("Кадр 1:");
    expect(text).toContain("Кадр 12:");
    expect(text).not.toMatch(/[—–]/);
  });

  it("явная команда пользователя важнее автоматического выбора", () => {
    expect(detectUserCompositionCommand("Сними всё с нижнего ракурса")).toBe("low_angle");
    const plan = planDirectorComposition({
      enabled: true,
      script: "Риелтор в квартире, используй ведущие линии",
      nicheText: "риелтор",
      framesCount: 4,
    });
    expect(plan.reason).toBe("user_command");
    expect(plan.frames.every((f) => f.preset === "leading_lines" && f.source === "user")).toBe(true);
  });

  it("фиксированный референс важнее: слой не вмешивается", () => {
    expect(hasFixedReferenceComposition("Повтори композицию как на референсе")).toBe(true);
    const plan = planDirectorComposition({
      enabled: true,
      script: "Сделай кадры один в один как на референсе, автосервис",
      framesCount: 4,
    });
    expect(plan.applied).toBe(false);
    expect(plan.reason).toBe("fixed_reference");
    expect(directorBreakdownInstruction(plan)).toBe("");
  });
});
