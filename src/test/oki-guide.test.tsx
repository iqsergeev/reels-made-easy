import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  GUIDE_REPLY_CREDITS,
  GUIDE_STEPS,
  areAllGuideStepsDone,
  emptyStepsMap,
  guideProgress,
  nextGuideStep,
  reconcileGuideSteps,
  shouldAutoOpenGuide,
  shouldShowGuideButton,
  type GuideSession,
  type GuideSetupFacts,
} from "@/lib/oki-guide";
import { GUIDE_TOOLS, runGuide, type GuideDeps } from "@/lib/oki-guide.server";
import { CabinetSidebar } from "@/components/cabinet/CabinetSidebar";

function baseFacts(overrides: Partial<GuideSetupFacts> = {}): GuideSetupFacts {
  return {
    admin: false,
    paid: false,
    balance: 100,
    allowance: 100,
    hasMemory: false,
    memorySummary: "",
    accounts: [],
    hasAnalysis: false,
    analysisCanStart: true,
    backingsCount: 0,
    hasAutopilot: false,
    postingSlots: ["10:00", "15:00", "20:00"],
    autopilotPublish: false,
    hasFirstReel: false,
    ...overrides,
  };
}

function makeDeps(opts: { facts?: GuideSetupFacts; initial?: GuideSession | null; modelReply?: GuideDeps["model"] } = {}) {
  let stored: GuideSession | null = opts.initial ?? null;
  const currentFacts = opts.facts ?? baseFacts();
  const debits: Array<{ userId: string; amount: number; reason: string }> = [];
  const paidRuns: string[] = [];
  let idCounter = 0;
  const deps: GuideDeps = {
    now: () => 1_766_500_000_000,
    newId: () => "id-" + String(++idCounter),
    load: async () => ({ ok: true, session: stored ? structuredClone(stored) : null }),
    save: async (_u, s) => {
      stored = structuredClone(s);
      return true;
    },
    remove: async () => {
      stored = null;
      return true;
    },
    facts: async () => currentFacts,
    model:
      opts.modelReply ??
      (async () => ({ text: "Отлично, идём дальше!", toolCalls: [] })),
    checkCredits: async () =>
      currentFacts.balance !== null && currentFacts.balance < 1
        ? { ok: false, balance: currentFacts.balance }
        : { ok: true, balance: currentFacts.balance },
    debitCredits: async (userId, amount, reason) => {
      debits.push({ userId, amount, reason });
      const nextBal = Math.max(0, (currentFacts.balance ?? 0) - amount);
      currentFacts.balance = nextBal;
      return { ok: true, balance: nextBal };
    },
    saveMemory: async () => ({ ok: true, summary: "Личный блог · 25-44" }),
    saveAutopilot: async (_u, patch) => ({
      ok: true,
      slots: patch.slots ?? ["10:00", "15:00", "20:00"],
      publish: Boolean(patch.publish),
    }),
    runPaidAction: async (_u, action) => {
      paidRuns.push(action.kind);
      return { ok: true, text: "Готово, запустил." };
    },
  };
  return { deps, debits, paidRuns, getStored: () => stored };
}

describe("oki-guide pure step & visibility logic", () => {
  it("defines 6 steps in exact order without Telegram and without open_screen tool", () => {
    expect(GUIDE_STEPS).toEqual(["memory", "socials", "analysis", "backings", "autopilot", "first_reel"]);
    const toolNames = GUIDE_TOOLS.map((t) => t.function.name);
    expect(toolNames).not.toContain("open_screen");
    expect(toolNames).toContain("finish_guide");
    expect(toolNames).toContain("show_upload_backings_card");
  });

  it("reconciles steps with real cabinet facts and hides button only when all 6 are done", () => {
    const partial = reconcileGuideSteps(
      { ...emptyStepsMap(), analysis: "skipped" },
      baseFacts({ hasMemory: true, accounts: [{ platform: "instagram", username: "alex" }], backingsCount: 2 }),
    );
    expect(partial.memory).toBe("done");
    expect(partial.socials).toBe("done");
    expect(partial.backings).toBe("done");
    expect(partial.analysis).toBe("skipped");
    expect(areAllGuideStepsDone(partial)).toBe(false);
    expect(shouldShowGuideButton(partial)).toBe(true);
    expect(guideProgress(partial).done).toBe(3);
    expect(nextGuideStep(partial)).toBe("autopilot");

    // 5 done + 1 skipped -> button MUST stay visible
    const fiveDoneOneSkipped = reconcileGuideSteps(
      { ...emptyStepsMap(), analysis: "skipped" },
      baseFacts({
        hasMemory: true,
        accounts: [{ platform: "instagram", username: "alex" }],
        hasAnalysis: false,
        backingsCount: 3,
        hasAutopilot: true,
        hasFirstReel: true,
      }),
    );
    expect(areAllGuideStepsDone(fiveDoneOneSkipped)).toBe(false);
    expect(shouldShowGuideButton(fiveDoneOneSkipped)).toBe(true);

    // All 6 done -> button disappears
    const allDone = reconcileGuideSteps(
      emptyStepsMap(),
      baseFacts({
        hasMemory: true,
        accounts: [{ platform: "instagram", username: "alex" }],
        hasAnalysis: true,
        backingsCount: 3,
        hasAutopilot: true,
        hasFirstReel: true,
      }),
    );
    expect(areAllGuideStepsDone(allDone)).toBe(true);
    expect(shouldShowGuideButton(allDone)).toBe(false);
  });

  it("auto-opens only for a new user with empty cabinet and stops after mark_auto_opened", async () => {
    const empty = emptyStepsMap();
    expect(shouldAutoOpenGuide(null, empty)).toBe(true);
    expect(shouldAutoOpenGuide({ autoOpened: true, status: "active" }, empty)).toBe(false);
    expect(shouldAutoOpenGuide({ autoOpened: false, status: "active" }, { ...empty, memory: "done" })).toBe(false);

    const { deps } = makeDeps({ facts: baseFacts() });
    const first = await runGuide("u1", { op: "status" }, deps);
    expect(first.ok).toBe(true);
    if (first.ok) expect(first.shouldAutoOpen).toBe(true);

    const marked = await runGuide("u1", { op: "mark_auto_opened" }, deps);
    expect(marked.ok).toBe(true);
    if (marked.ok) {
      expect(marked.shouldAutoOpen).toBe(false);
      expect(marked.session.autoOpened).toBe(true);
      expect(marked.session.messages.length).toBeGreaterThan(0);
    }
  });
});

describe("oki-guide server engine: billing, paid confirmation, finish_guide", () => {
  it("charges 1 credit per reply even for admin accounts (no admin bypass)", async () => {
    const { deps, debits } = makeDeps({ facts: baseFacts({ admin: true, balance: 50 }) });
    const res = await runGuide("admin-1", { op: "message", text: "Расскажи про шаг 1" }, deps);
    expect(res.ok).toBe(true);
    expect(debits).toHaveLength(1);
    expect(debits[0]).toEqual({ userId: "admin-1", amount: GUIDE_REPLY_CREDITS, reason: "oki_guide" });
    if (res.ok) expect(res.facts.balance).toBe(49);
  });

  it("proposes paid action without running it until explicit confirm", async () => {
    let called = 0;
    const { deps, paidRuns } = makeDeps({
      facts: baseFacts({ accounts: [{ platform: "instagram", username: "alex" }], balance: 100 }),
      modelReply: async () => {
        called += 1;
        if (called === 1) {
          return {
            text: "",
            toolCalls: [{ id: "tc1", name: "propose_paid_action", args: { kind: "analysis" } }],
          };
        }
        return { text: "Подтверди запуск разбора на карточке ниже.", toolCalls: [] };
      },
    });

    const proposed = await runGuide("u2", { op: "message", text: "Разбери аккаунт" }, deps);
    expect(proposed.ok).toBe(true);
    expect(paidRuns).toEqual([]);
    if (!proposed.ok) return;
    expect(proposed.session.pendingAction?.kind).toBe("analysis");
    expect(proposed.session.pendingAction?.price).toBe(20);

    const confirmed = await runGuide("u2", { op: "confirm", id: proposed.session.pendingAction!.id }, deps);
    expect(confirmed.ok).toBe(true);
    expect(paidRuns).toEqual(["analysis"]);
    if (confirmed.ok) expect(confirmed.session.pendingAction).toBeNull();
  });

  it("handles finish_guide tool explicitly while keeping button visible if steps are skipped", async () => {
    const { deps } = makeDeps({
      facts: baseFacts({ hasMemory: true }),
      modelReply: async () => ({
        text: "",
        toolCalls: [{ id: "tc-fin", name: "finish_guide", args: { summary: "Базовая настройка завершена." } }],
      }),
    });
    const res = await runGuide("u3", { op: "message", text: "Пока хватит" }, deps);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.session.status).toBe("done");
      // Остальные шаги не выполнены -> кнопка «?» остаётся
      expect(res.showButton).toBe(true);
    }
  });
});

describe("CabinetSidebar start guide button", () => {
  it("renders ? button next to New chat when showStartGuide=true and hides when false", () => {
    const onNew = vi.fn();
    const onGuide = vi.fn();
    const { rerender } = render(
      <CabinetSidebar items={[]} onNewChat={onNew} onStartGuide={onGuide} showStartGuide={true} />,
    );
    expect(screen.getByTestId("sidebar-new-chat")).toBeTruthy();
    expect(screen.getByTestId("sidebar-start-guide")).toBeTruthy();

    rerender(<CabinetSidebar items={[]} onNewChat={onNew} onStartGuide={onGuide} showStartGuide={false} />);
    expect(screen.getByTestId("sidebar-new-chat")).toBeTruthy();
    expect(screen.queryByTestId("sidebar-start-guide")).toBeNull();
  });
});
