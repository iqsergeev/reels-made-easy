import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LangProvider } from "@/lib/i18n";
import { normalizeYapingPreset, yapingPresetPrompt, YAPING_PRESET_LABELS } from "@/lib/yaping-presets";
import { prepareYaping } from "@/lib/yaping.server";
import { generateDailyPlan } from "@/lib/yaping-daily.server";
import { getScenarioCardById, scenarioBriefPromptRule } from "@/lib/oki-scenario-cards";
import { resetYapingMemory, Yaping } from "@/components/cabinet/Yaping";

const { prepareMock } = vi.hoisted(() => ({ prepareMock: vi.fn(async (_: unknown) => ({ ok: false as const, code: "failed" as const })) }));
vi.mock("@/lib/yaping.functions", () => ({ prepareYapingScript: prepareMock }));
vi.mock("@/lib/yaping-daily.functions", () => ({
  createYapingDailyPlan: vi.fn(async () => ({ ok: false, code: "failed" })),
  loadYapingDailyPlan: vi.fn(async () => null),
  replaceYapingDailyCard: vi.fn(),
  reviseYapingDailyCard: vi.fn(),
  saveYapingDailyPlan: vi.fn(async () => ({ ok: true })),
}));

const profile = { niche: "marketing", niche_subtype: null, brief_product: "xReels - платформа для рилс", brief_audience: "эксперты", brief_tone: "ty", about: "Создаю xReels" };
const script = Array.from({ length: 8 }, (_, i) => "Я запустил платформу и понял одну важную вещь номер " + i + ".").join("\n");

afterEach(() => { cleanup(); resetYapingMemory?.(); prepareMock.mockClear(); });

describe("пресет «Создатель платформы»", () => {
  it("копирайт без длинного тире и запрещённых слов", () => {
    const all = JSON.stringify(YAPING_PRESET_LABELS) + yapingPresetPrompt("founder", "ru");
    expect(all).not.toMatch(/—|xreels\.fun|Zernio|HeyGen|Supabase/);
    expect(YAPING_PRESET_LABELS.ru.founder.label).toBe("Создатель платформы");
    expect(normalizeYapingPreset("x")).toBe("default");
    expect(yapingPresetPrompt("default")).toBe("");
    expect(yapingPresetPrompt("founder")).toMatch(/first person as the founder/);
  });

  it("серверный промпт одиночного сценария включает пресет", async () => {
    const writeScript = vi.fn(async (_i: string, _x: string) => script);
    const res = await prepareYaping("ru", { enabled: true, canUse: async () => true, readProfile: async () => profile, takeSlot: () => true, writeScript }, "founder");
    expect(res.ok).toBe(true);
    expect(writeScript.mock.calls[0]![0]).toMatch(/PRESET: platform founder/);
    await prepareYaping("ru", { enabled: true, canUse: async () => true, readProfile: async () => profile, takeSlot: () => true, writeScript });
    expect(writeScript.mock.calls[1]![0]).not.toMatch(/PRESET/);
  });

  it("план на день передаёт пресет в промпт", async () => {
    const writeJson = vi.fn(async (_i: string, _x: string) => "{}");
    await generateDailyPlan("ru", { enabled: true, canUse: async () => true, readProfile: async () => profile, takeSlot: () => true, writeJson }, "founder");
    expect(writeJson.mock.calls[0]![0]).toMatch(/PRESET: platform founder/);
  });

  it("OKI: вариант темы в сценарии яппинга и правило промпта", () => {
    const card = getScenarioCardById("yapping")!;
    expect(card.steps[0]!.options.some((o) => o.label === "Создатель платформы")).toBe(true);
    expect(scenarioBriefPromptRule(card, "ru")).toMatch(/Создатель платформы/);
  });

  it("UI: выбор пресета уходит в запрос", async () => {
    render(<LangProvider><Yaping /></LangProvider>);
    fireEvent.click(screen.getByRole("radio", { name: "Platform founder" }));
    fireEvent.click(screen.getByRole("button", { name: /Write a script/ }));
    await waitFor(() => expect(prepareMock).toHaveBeenCalled());
    expect(prepareMock.mock.calls[0]![0]).toEqual({ data: { lang: "en", preset: "founder" } });
  });
});
