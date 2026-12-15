import { beforeEach, describe, expect, it, vi } from "vitest";

const access = vi.fn<() => Promise<"subscription" | "not_configured" | null>>(async () => null);
vi.mock("@/lib/oki-gate.server", () => ({ checkOkiAccess: () => access() }));
const gate = vi.fn();
const charge = vi.fn(async (_p: unknown) => ({
  credits: 1,
  balance: 2499,
  plan: "paid",
  allowance: 2500,
}));
vi.mock("@/lib/oki-billing.server", () => ({
  okiCreditsGate: () => gate(),
  chargeAiUsage: (p: unknown) => charge(p as never),
}));
const runAgent = vi.fn();
vi.mock("@/lib/oki-agent.server", () => ({
  realAgentDeps: () => ({}),
  runAgent: (...a: unknown[]) => runAgent(...a),
}));

import { runAgentFor } from "@/lib/oki-agent.functions";
import { recordAiUsage } from "@/lib/ai-usage.server";

beforeEach(() => {
  access.mockReset();
  access.mockResolvedValue(null);
  gate.mockReset();
  gate.mockResolvedValue({
    ok: true,
    admin: false,
    balance: 2500,
    account: { balance: 2500, allowance: 2500, periodEnd: null, plan: "paid" },
  });
  runAgent.mockReset();
  charge.mockClear();
});

describe("oki-agent: доступ и кредиты как у чата OKI", () => {
  it("без подписки - заглушка, ход агента не запускается", async () => {
    access.mockResolvedValue("subscription");
    const res = await runAgentFor({} as never, "u1", { op: "start", text: "настрой всё" });
    expect(res).toEqual({ ok: false, error: "blocked", blocked: "subscription" });
    expect(runAgent).not.toHaveBeenCalled();
  });

  it("кредиты закончились - карточка «Кредиты закончились», модель не зовём", async () => {
    gate.mockResolvedValue({
      ok: false,
      reason: "no_credits",
      balance: 0,
      account: {},
      info: { credits: 0, balance: 0 },
    });
    const res = await runAgentFor({} as never, "u1", { op: "message", text: "дальше" });
    expect(res.ok).toBe(false);
    expect(!res.ok && res.blocked).toBe("no_credits");
    expect(runAgent).not.toHaveBeenCalled();
  });

  it("пауза и сброс доступны всегда, без проверки подписки", async () => {
    access.mockResolvedValue("subscription");
    runAgent.mockResolvedValue({ ok: true, session: null });
    expect((await runAgentFor({} as never, "u1", { op: "reset" })).ok).toBe(true);
    expect(access).not.toHaveBeenCalled();
  });

  it("ход с моделью списывается как ответ OKI (метка oki-agent, журнал oki_agent)", async () => {
    runAgent.mockImplementation(async () => {
      recordAiUsage({
        kind: "oki-agent",
        model: "m",
        promptTokens: 1000,
        completionTokens: 100,
        ok: true,
      });
      return { ok: true, session: null };
    });
    const res = await runAgentFor({} as never, "u1", { op: "message", text: "Я тренер" });
    expect(res.ok && res.billing?.credits).toBe(1);
    expect(charge).toHaveBeenCalledWith(
      expect.objectContaining({ billableKinds: ["oki-agent"], kind: "oki_agent", admin: false }),
    );
  });
});
