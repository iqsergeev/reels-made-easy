import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LangProvider } from "@/lib/i18n";
import {
  canRecordYapingVideo,
  readYapingDemoQuota,
  recordDemoYappingScenario,
  type YapingDemoLimitDeps,
} from "@/lib/yaping-demo-limit.server";
import { prepareYaping } from "@/lib/yaping.server";
import { generateDailyPlan } from "@/lib/yaping-daily.server";
import { resetYapingMemory, Yaping } from "@/components/cabinet/Yaping";

const { prepareMock, createDailyMock } = vi.hoisted(() => ({
  prepareMock: vi.fn(),
  createDailyMock: vi.fn(),
}));

vi.mock("@/lib/yaping.functions", () => ({
  prepareYapingScript: prepareMock,
}));

vi.mock("@/lib/yaping-daily.functions", () => ({
  createYapingDailyPlan: createDailyMock,
  loadYapingDailyPlan: vi.fn(async () => null),
  replaceYapingDailyCard: vi.fn(async () => ({ ok: false, code: "demo-limit" })),
  reviseYapingDailyCard: vi.fn(async () => ({ ok: false, code: "demo-limit" })),
  saveYapingDailyPlan: vi.fn(async () => ({ ok: true })),
}));

const USER = "11111111-1111-4111-8111-111111111111";
const NOW = Date.parse("2026-12-22T12:00:00Z");

function makeDeps(overrides: Partial<YapingDemoLimitDeps> = {}): YapingDemoLimitDeps {
  return {
    isAdmin: vi.fn(async () => false),
    loadProfile: vi.fn(async () => ({
      subscription_status: "free",
      subscription_expires_at: null,
    })),
    countDemoUsage: vi.fn(async () => 0),
    insertDemoUsage: vi.fn(async () => {}),
    now: NOW,
    ...overrides,
  };
}

const sampleScript = [
  "Главная ошибка при съёмке рилс очень проста.",
  "Многие пытаются говорить идеально, как дикторы, и теряют живую эмоцию.",
  "Зрителю важно почувствовать настоящего человека уже в первые две секунды.",
  "Попробуй сегодня записать один дубль с телефона и выложить без лишнего монтажа.",
].join("\n");

afterEach(() => {
  cleanup();
  resetYapingMemory();
  vi.clearAllMocks();
});

describe("Яппинг в демо-доступе: лимит 5 сценариев и безлимит на подписках", () => {
  it("разрешает 1-5 сценариев в демо-доступе и блокирует 6-й", async () => {
    for (let used = 0; used < 5; used++) {
      const q = await readYapingDemoQuota(USER, makeDeps({ countDemoUsage: async () => used }));
      expect(q).toEqual({
        unlimited: false,
        allowed: true,
        used,
        limit: 5,
        remaining: 5 - used,
      });
    }

    const exhausted = await readYapingDemoQuota(USER, makeDeps({ countDemoUsage: async () => 5 }));
    expect(exhausted).toEqual({
      unlimited: false,
      allowed: false,
      used: 5,
      limit: 5,
      remaining: 0,
    });
  });

  it("считает запись видео доступной в демо-доступе и на подписке", async () => {
    expect(await canRecordYapingVideo(USER, makeDeps({ countDemoUsage: async () => 5 }))).toBe(true);
    expect(
      await canRecordYapingVideo(
        USER,
        makeDeps({
          loadProfile: async () => ({
            subscription_status: "active",
            subscription_expires_at: "2027-01-22T00:00:00Z",
          }),
          countDemoUsage: async () => 50,
        }),
      ),
    ).toBe(true);
  });

  it("даёт безлимитный доступ на активной подписке «Базовый» / «Полный доступ» и админу", async () => {
    const paidDeps = makeDeps({
      loadProfile: async () => ({
        subscription_status: "active",
        subscription_expires_at: "2027-01-22T00:00:00Z",
      }),
      countDemoUsage: vi.fn(async () => 42),
    });
    const paid = await readYapingDemoQuota(USER, paidDeps);
    expect(paid.unlimited).toBe(true);
    expect(paid.allowed).toBe(true);
    expect(paidDeps.countDemoUsage).not.toHaveBeenCalled();

    const adminDeps = makeDeps({ isAdmin: async () => true, countDemoUsage: vi.fn(async () => 99) });
    const admin = await readYapingDemoQuota(USER, adminDeps);
    expect(admin.unlimited).toBe(true);
    expect(admin.allowed).toBe(true);
    expect(adminDeps.countDemoUsage).not.toHaveBeenCalled();
  });

  it("фиксирует использование сценария через insertDemoUsage", async () => {
    const deps = makeDeps();
    await recordDemoYappingScenario(USER, "oki-yapping", deps);
    expect(deps.insertDemoUsage).toHaveBeenCalledWith(USER, "oki-yapping");
  });

  it("prepareYaping блокирует генерацию кодом demo-limit на 6-м сценарии и зовёт onSuccess только при успехе", async () => {
    const onSuccess = vi.fn(async () => {});
    const writeScript = vi.fn(async () => sampleScript);
    const baseDeps = {
      enabled: true,
      canUse: async () => true,
      readProfile: async () => ({
        niche: "blog",
        niche_subtype: null,
        brief_product: "Контент",
        brief_audience: "эксперты",
        brief_tone: "ty",
        about: null,
      }),
      takeSlot: () => true,
      writeScript,
      onSuccess,
    };

    const blocked = await prepareYaping("ru", {
      ...baseDeps,
      checkDemoLimit: async () => false,
    });
    expect(blocked).toEqual({ ok: false, code: "demo-limit" });
    expect(writeScript).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();

    const ok = await prepareYaping("ru", {
      ...baseDeps,
      checkDemoLimit: async () => true,
    });
    expect(ok.ok).toBe(true);
    expect(onSuccess).toHaveBeenCalledTimes(1);
  });

  it("generateDailyPlan возвращает demo-limit, когда 5 демо-сценариев исчерпаны", async () => {
    const writeJson = vi.fn(async () => "{}");
    const res = await generateDailyPlan("ru", {
      enabled: true,
      canUse: async () => true,
      checkDemoLimit: async () => false,
      readProfile: async () => ({
        niche: "blog",
        niche_subtype: null,
        brief_product: "Контент",
        brief_audience: "эксперты",
        brief_tone: "ty",
        about: null,
      }),
      takeSlot: () => true,
      writeJson,
    });
    expect(res).toEqual({ ok: false, code: "demo-limit" });
    expect(writeJson).not.toHaveBeenCalled();
  });

  it("UI Яппинга показывает карточку апселла PlanLimitCard на 6-м сценарии (код demo-limit)", async () => {
    prepareMock.mockResolvedValue({ ok: false, code: "demo-limit" });
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <Yaping />
      </LangProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Подготовить сценарий" }));

    const upsell = await screen.findByTestId("yaping-demo-limit-upsell");
    expect(upsell).toBeInTheDocument();
    expect(screen.getByTestId("plan-limit")).toHaveAttribute("data-reason", "yapping");
    expect(screen.getByTestId("plan-limit-lead")).toHaveTextContent(
      "Бесплатные 5 сценариев Яппинга в демо-доступе закончились.",
    );
    expect(screen.getByTestId("plan-limit-tab-basic")).toHaveTextContent("Базовый");
    expect(screen.getByTestId("plan-limit-tab-full")).toHaveTextContent("Полный доступ");
    await waitFor(() => {
      expect(upsell.textContent).not.toMatch(/тариф|—/i);
    });
  });
});
