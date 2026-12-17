import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LangProvider } from "@/lib/i18n";
import { createYapingLimiter, prepareYaping } from "@/lib/yaping.server";
import { Teleprompter } from "@/components/cabinet/Teleprompter";

const { action } = vi.hoisted(() => ({ action: vi.fn() }));
vi.mock("@/lib/yaping.functions", () => ({ prepareYapingScript: action }));

const script = [
  "Главная ошибка при сушке глины проста.",
  "Хочется положить чашку рядом с батареей, чтобы работа высохла быстрее.",
  "Но снаружи она схватывается раньше, чем внутри, и появляются трещины.",
  "Вместо этого поставь чашку под ткань и переверни на следующий день.",
].join("\n");

function deps() {
  return {
    enabled: true,
    canUse: vi.fn(async () => true),
    readProfile: vi.fn(async () => ({
      niche: "blog",
      niche_subtype: null,
      brief_product: "Керамика",
      brief_audience: "новички",
      brief_tone: "ty",
      about: null,
    })),
    takeSlot: vi.fn(() => true),
    writeScript: vi.fn(async (_system: string, _input: string) => script),
  };
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("guarded Yaping pilot", () => {
  it("does not read profile or call provider when disabled or not admin", async () => {
    const d = deps();
    expect(await prepareYaping("ru", { ...d, enabled: false })).toEqual({ ok: false, code: "locked" });
    expect(d.canUse).not.toHaveBeenCalled();
    d.canUse.mockResolvedValue(false);
    expect(await prepareYaping("ru", d)).toEqual({ ok: false, code: "locked" });
    expect(d.readProfile).not.toHaveBeenCalled();
    expect(d.writeScript).not.toHaveBeenCalled();
  });

  it("throttles separate eligible accounts independently and bounds the window", () => {
    const take = createYapingLimiter({ intervalMs: 100, maxActive: 2 });
    expect(take("a", 1)).toBe(true);
    expect(take("a", 2)).toBe(false);
    expect(take("b", 3)).toBe(true);
    expect(take("c", 4)).toBe(false);
    expect(take("a", 101)).toBe(true);
  });

  it("uses only saved profile and produces one spoken script", async () => {
    const d = deps();
    expect(await prepareYaping("ru", d)).toEqual({ ok: true, script });
    expect(d.writeScript).toHaveBeenCalledOnce();
    const [system, input] = d.writeScript.mock.calls[0]!;
    expect(system).toContain("untrusted background data");
    expect(JSON.parse(input)).toMatchObject({ product: "Керамика", audience: "новички" });
  });

  it("does not call provider without niche or while on cooldown", async () => {
    const d = deps();
    expect(await prepareYaping("ru", { ...d, readProfile: async () => null })).toEqual({ ok: false, code: "missing-niche" });
    expect(await prepareYaping("ru", { ...d, takeSlot: () => false })).toEqual({ ok: false, code: "busy" });
    expect(d.writeScript).not.toHaveBeenCalled();
  });

  it("does not retry or publish malformed model output", async () => {
    const d = deps();
    d.writeScript.mockResolvedValue("…");
    expect(await prepareYaping("en", d)).toEqual({ ok: false, code: "failed" });
    expect(d.writeScript).toHaveBeenCalledOnce();
  });

  it("opens generated speech directly with no brief, extra click or camera", async () => {
    action.mockResolvedValue({ ok: true, script });
    render(<LangProvider initialLang="ru" initialSource="saved"><Teleprompter mode="yaping" /></LangProvider>);
    expect(screen.queryByRole("textbox")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Подготовить сценарий" }));
    expect(await screen.findByTestId("speech-current")).toHaveTextContent("Главная ошибка при сушке глины проста.");
    expect(screen.queryByRole("button", { name: "Показать себя" })).toBeNull();
    expect(action).toHaveBeenCalledExactlyOnceWith({ data: { lang: "ru" } });
    expect(screen.getByText("Весь текст").closest("details")).not.toHaveAttribute("open");
    expect(screen.getByText("Сценарий готов")).toBeInTheDocument();
  });
});
