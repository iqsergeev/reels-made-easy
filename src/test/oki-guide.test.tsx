import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  GUIDE_REPLY_CREDITS,
  GUIDE_STEPS,
  areAllGuideStepsDone,
  emptyStepsMap,
  guideProgress,
  nextGuideStep,
  nextGuideStepAfter,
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

describe("oki-guide anti-loop & referral new-user full setup flow", () => {
  it("never duplicates intro message when mark_auto_opened and start both run for a new referral user", async () => {
    const { deps } = makeDeps({ facts: baseFacts() });
    const status = await runGuide("ref-u1", { op: "status" }, deps);
    expect(status.ok).toBe(true);
    if (status.ok) expect(status.shouldAutoOpen).toBe(true);

    const opened = await runGuide("ref-u1", { op: "mark_auto_opened" }, deps);
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    expect(opened.session.messages).toHaveLength(1);

    const started = await runGuide("ref-u1", { op: "start" }, deps);
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    expect(started.session.messages).toHaveLength(1);
  });

  it("moves forward through all setup steps without bouncing back to step 1 on refresh_facts or skip", async () => {
    let savedMemory = false;
    let savedAutopilot = false;
    const factsState = baseFacts();
    let modelTurn = 0;

    const { deps, debits } = makeDeps({
      facts: factsState,
      modelReply: async () => {
        modelTurn += 1;
        if (modelTurn === 1) {
          return {
            text: "",
            toolCalls: [
              {
                id: "tc-mem",
                name: "save_memory_portrait",
                args: {
                  product: "Амбассадор xReels",
                  audience: "блогеры и маркетологи",
                  about: "Продвигаю платформу автоматизации Reels",
                  tone: "дружелюбный, экспертный",
                },
              },
            ],
          };
        }
        return { text: "Память сохранил! Следующий шаг - подключить соцсети.", toolCalls: [] };
      },
    });

    deps.saveMemory = async () => {
      savedMemory = true;
      factsState.hasMemory = true;
      factsState.memorySummary = "Амбассадор xReels · блогеры и маркетологи";
      return { ok: true, summary: factsState.memorySummary };
    };
    deps.saveAutopilot = async (_u, patch) => {
      savedAutopilot = true;
      factsState.hasAutopilot = true;
      factsState.postingSlots = patch.slots ?? ["10:00", "15:00", "20:00"];
      factsState.autopilotPublish = Boolean(patch.publish);
      return { ok: true, slots: factsState.postingSlots, publish: factsState.autopilotPublish };
    };

    // 1. Auto-open for new user from ?ref=...
    const opened = await runGuide("ref-u2", { op: "mark_auto_opened" }, deps);
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    const introText = opened.session.messages[0]!.text;
    expect(opened.session.currentStep).toBe("memory");

    // 2. User answers step 1 -> memory saved, advances to socials
    const afterMem = await runGuide("ref-u2", { op: "message", text: "Амбассадор xReels, блогер и маркетолог" }, deps);
    expect(afterMem.ok).toBe(true);
    expect(savedMemory).toBe(true);
    expect(debits).toHaveLength(1);
    if (!afterMem.ok) return;
    expect(afterMem.steps.memory).toBe("done");
    expect(afterMem.session.currentStep).toBe("socials");

    // 3. User clicks "Проверить подключение" before connecting -> stays on socials, NEVER repeats step 1 intro
    const refreshed = await runGuide("ref-u2", { op: "refresh_facts" }, deps);
    expect(refreshed.ok).toBe(true);
    if (!refreshed.ok) return;
    expect(refreshed.session.currentStep).toBe("socials");
    const lastAfterRefresh = refreshed.session.messages[refreshed.session.messages.length - 1]!.text;
    expect(lastAfterRefresh).not.toContain(introText);
    expect(lastAfterRefresh).toContain("Пока не вижу подключённого аккаунта");

    // 4. User clicks "Пропустить шаг" on socials -> advances to analysis (NEVER loops back to memory)
    const skippedSocials = await runGuide("ref-u2", { op: "skip", step: "socials" }, deps);
    expect(skippedSocials.ok).toBe(true);
    if (!skippedSocials.ok) return;
    expect(skippedSocials.steps.socials).toBe("skipped");
    expect(skippedSocials.session.currentStep).toBe("analysis");
    expect(skippedSocials.session.messages[skippedSocials.session.messages.length - 1]!.text).not.toContain(introText);

    // 5. Skip analysis & backings -> reaches autopilot -> save_autopilot advances to first_reel
    const skippedAnalysis = await runGuide("ref-u2", { op: "skip", step: "analysis" }, deps);
    expect(skippedAnalysis.ok && skippedAnalysis.session.currentStep).toBe("backings");

    const skippedBackings = await runGuide("ref-u2", { op: "skip", step: "backings" }, deps);
    expect(skippedBackings.ok && skippedBackings.session.currentStep).toBe("autopilot");

    const afterAutopilot = await runGuide(
      "ref-u2",
      { op: "save_autopilot", slots: ["10:00", "15:00", "20:00"], publish: false },
      deps,
    );
    expect(afterAutopilot.ok).toBe(true);
    expect(savedAutopilot).toBe(true);
    if (!afterAutopilot.ok) return;
    expect(afterAutopilot.steps.autopilot).toBe("done");
    expect(afterAutopilot.session.currentStep).toBe("first_reel");

    // Verify intro message appeared ONLY ONCE in the entire conversation
    const introCount = afterAutopilot.session.messages.filter((m) => m.text.includes("помогу настроить кабинет за пару минут")).length;
    expect(introCount).toBe(1);
  });

  it("nextGuideStepAfter advances forward even if earlier step is still pending", () => {
    const steps = { ...emptyStepsMap(), socials: "skipped" as const };
    expect(nextGuideStepAfter(steps, "socials")).toBe("analysis");
    expect(nextGuideStepAfter({ ...steps, analysis: "skipped" }, "analysis")).toBe("backings");
  });

  it("uses real profiles column autopilot_auto_publish and never non-existent autopilot_publish", async () => {
    const { readFileSync } = await import("node:fs");
    const srvSrc = readFileSync("src/lib/oki-guide.server.ts", "utf8");
    expect(srvSrc).toContain("autopilot_auto_publish");
    expect(srvSrc).not.toContain("autopilot_publish");
    expect(srvSrc).toContain("saveMemoryLayers");
  });
});
