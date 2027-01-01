import { describe, expect, it } from "vitest";
import {
  detectGoalFromText,
  formatFrameCuesForPrompt,
  selectFrameCues,
  detectNicheFromText,
  formatMechanismsForPrompt,
  hasFiveWordOverlap,
  honestFallbackMessage,
  isHookUniqueInBatch,
  jaccardWords,
  rankMechanismsForContext,
  sanitizeHookText,
  validateMechanismAuto,
  type HookMechanismRecord,
} from "@/lib/oki-hook-library";
import { ADMIN_TABS, parseAdminTab } from "@/lib/admin-panel";

function mkMech(overrides: Partial<HookMechanismRecord> = {}): HookMechanismRecord {
  return {
    id: "m1",
    niche_id: "n1",
    language: "ru",
    name: "Ошибка при выборе",
    target_audience: "Владельцы авто",
    audience_code: "car_owners",
    trigger: "Страх переплаты",
    trigger_code: "overpay",
    structure: ["Шаг 1", "Шаг 2"],
    structure_code: "warning",
    frame_condition_code: "any",
    short_template: "Не делай {услуга}, пока не проверишь {деталь}",
    long_template: "Если ты едешь на {услуга}, сначала проверь {деталь} - иначе переплатишь.",
    frame_requirements: { needs_visual: true, visual_elements: ["деталь"], works_without_frame: true },
    goals: ["trust"],
    contraindications: "",
    dedup_key: "dk1",
    status: "approved",
    evidence_level: "multi_source",
    quality_score: 85,
    ...overrides,
  };
}

describe("oki-hook-library", () => {
  it("определяет 5 стартовых ниш и возвращает null для неизвестного текста", () => {
    expect(detectNicheFromText("Детейлинг и полировка кузова в СТО")).toBe("auto_service");
    expect(detectNicheFromText("Маникюр и уход за ногтями в салоне красоты")).toBe("beauty");
    expect(detectNicheFromText("Уютная кофейня и бариста готовят латте")).toBe("food_service");
    expect(detectNicheFromText("Ипотека и покупка квартиры в новостройке")).toBe("real_estate");
    expect(detectNicheFromText("Сетевой бизнес без спама и уговоров")).toBe("mlm_network");
    expect(detectNicheFromText("Прогулка по осеннему лесу")).toBeNull();
  });

  it("убирает длинное тире, хештеги и нумерацию", () => {
    expect(sanitizeHookText("1. «Ошибка — которая стоит дорого» #reels")).toBe("Ошибка - которая стоит дорого");
  });

  it("автопроверка ловит клише, сторонние сервисы и дословное копирование", () => {
    const good = validateMechanismAuto(mkMech(), "Совсем другой исходный текст про замену масла");
    expect(good.ok).toBe(true);

    const cliche = validateMechanismAuto(mkMech({ short_template: "Главная деталь в этом видео про авто" }));
    expect(cliche.ok).toBe(false);
    expect(cliche.reasons).toContain("generic_cliche");

    const provider = validateMechanismAuto(mkMech({ long_template: "Собрано через OpenAI и Zernio для тебя" }));
    expect(provider.ok).toBe(false);
    expect(provider.reasons).toContain("banned_provider_mention");

    const src = "Никогда не меняй тормозные колодки без проверки дисков на станции";
    expect(hasFiveWordOverlap("Никогда не меняй тормозные колодки без проверки", src)).toBe(true);
    const copied = validateMechanismAuto(
      mkMech({ short_template: "Никогда не меняй тормозные колодки без проверки" }),
      src,
    );
    expect(copied.ok).toBe(false);
    expect(copied.reasons).toContain("copied_from_source");
  });

  it("защищает пачку от повторов и почти одинаковых формулировок", () => {
    const used = ["Не покупай квартиру в новостройке, пока не проверишь застройщика"];
    expect(isHookUniqueInBatch("Не покупай квартиру в новостройке, пока не проверишь застройщика", used)).toBe(false);
    expect(isHookUniqueInBatch("Не покупай квартиру в новостройке без этой проверки", used)).toBe(false);
    expect(isHookUniqueInBatch("Три скрытых дефекта при приёмке квартиры от застройщика", used)).toBe(true);
    expect(jaccardWords("проверка тормозов перед зимой", "проверка тормозов перед зимой в сервисе")).toBeGreaterThan(0.6);
  });

  it("определяет цель ролика и ранжирует механизмы с разнообразием триггеров (<=1 risk_warning)", () => {
    expect(detectGoalFromText("Приёмка квартиры, цель - запись на сопровождение")).toBe("booking");
    expect(detectGoalFromText("Стерильность инструментов, цель - доверие")).toBe("trust");
    expect(detectGoalFromText("Продажа видовой квартиры, заявки от покупателей")).toBe("sale");

    const list = [
      mkMech({ id: "a", trigger_code: "expert_care", structure_code: "s1", quality_score: 90, frame_requirements: { works_without_frame: false } }),
      mkMech({ id: "b", trigger_code: "expert_care", structure_code: "s2", quality_score: 88, goals: ["booking"] }),
      mkMech({ id: "c", trigger_code: "benefit", structure_code: "s3", quality_score: 85, goals: ["booking"] }),
      mkMech({ id: "r1", trigger_code: "risk_warning", structure_code: "s4", quality_score: 95, goals: ["booking"] }),
      mkMech({ id: "r2", trigger_code: "risk_warning", structure_code: "s5", quality_score: 94, goals: ["booking"] }),
    ];
    const noFrame = rankMechanismsForContext(list, { hasFrames: false, goal: "booking", limit: 4 });
    expect(noFrame.map((x) => x.id)).not.toContain("a");
    expect(noFrame.filter((x) => x.trigger_code === "risk_warning").length).toBeLessThanOrEqual(1);
    const block = formatMechanismsForPrompt(noFrame, "ru", "booking");
    expect(block).toContain("[b]");
    expect(block).not.toContain("Короткий шаблон:");
    expect(block).toContain("ЗАПРЕТ НА ВЫДУМАННЫЕ ФАКТЫ");
  });

  it("честные сообщения запасного варианта на русском, на «ты» и без длинного тире", () => {
    for (const kind of ["scarce_niche", "unknown_niche", "no_frames"] as const) {
      const msg = honestFallbackMessage(kind, "ru");
      expect(msg).not.toContain("—");
      expect(msg).not.toMatch(/\bвы\b/i);
    }
  });

  it("в режиме привязки к кадру передаёт только короткие видимые детали и запрет на выдумки", () => {
    const list = [
      mkMech({
        niche_slug: "auto_service",
        frame_requirements: {
          visual_elements: ["Тормозной диск крупным планом", "Текст с предупреждением", "{деталь}"],
        },
      }),
      mkMech({
        id: "x",
        niche_slug: "auto_service",
        status: "archived",
        frame_requirements: { visual_elements: ["Грязный автомобиль"] },
      }),
      mkMech({
        id: "y",
        niche_slug: "auto_service",
        frame_requirements: { visual_elements: ["Работающее диагностическое оборудование"] },
      }),
    ];
    const selected = selectFrameCues(list, "Диагностика тормозного диска");
    expect(selected.cues).toEqual([
      "конкретная деталь автомобиля или приборной панели",
      "действие мастера и инструмент у него в руках",
    ]);
    expect(selected.mechanisms.map((m) => m.id)).not.toContain("x");
    const block = formatFrameCuesForPrompt(selected.cues, "ru");
    expect(block).toContain("конкретная деталь автомобиля");
    expect(block).toContain("Не выдумывай факты");
    expect(block).not.toContain("Не делай");
    expect(block).not.toContain("Триггер");
    expect(block).not.toMatch(/[—–]/);
    expect(formatFrameCuesForPrompt([], "ru")).toBe("");
  });

  it("вкладка hooks добавлена в админ-панель", () => {
    expect(ADMIN_TABS).toContain("hooks");
    expect(parseAdminTab("hooks")).toBe("hooks");
  });
});
