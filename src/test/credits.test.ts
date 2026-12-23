import { describe, expect, it, vi } from "vitest";
import {
  CREDIT_COSTS,
  PLAN_MONTHLY_CREDITS,
  addMonth,
  creditCoverage,
  formatCredits,
  remainingRatio,
  rollPeriod,
  usedPercent,
} from "@/lib/credits";
import { creditPlanFor, debitCredits, ensureUserCredits, nextCreditsState } from "@/lib/credits.server";

describe("credits config and math", () => {
  it("paid plan gives 2500 credits a month, costs live in one place", () => {
    expect(PLAN_MONTHLY_CREDITS.paid).toBe(2500);
    expect(CREDIT_COSTS).toEqual({ carousel: 10, video: 50, analysis: 20, okiAnswer: 1 });
  });
  it("coverage = balance divided by the cost of each action", () => {
    expect(creditCoverage(2500)).toEqual({ carousel: 250, video: 50, analysis: 125, okiAnswer: 2500 });
    expect(creditCoverage(49)).toEqual({ carousel: 4, video: 0, analysis: 2, okiAnswer: 49 });
    expect(creditCoverage(-5)).toEqual({ carousel: 0, video: 0, analysis: 0, okiAnswer: 0 });
  });
  it("used percent and remaining ratio", () => {
    expect(usedPercent(2500, 2500)).toBe(0);
    expect(usedPercent(1875, 2500)).toBe(25);
    expect(usedPercent(0, 2500)).toBe(100);
    expect(remainingRatio(1250, 2500)).toBe(0.5);
    expect(remainingRatio(5, 0)).toBe(0);
  });
  it("addMonth clamps to the last day", () => {
    expect(addMonth(new Date("2026-01-31T10:00:00Z")).toISOString()).toBe("2026-02-28T10:00:00.000Z");
    expect(addMonth(new Date("2026-12-11T10:00:00Z")).toISOString()).toBe("2027-01-11T10:00:00.000Z");
  });
  it("rollPeriod moves the window until it covers now", () => {
    const r = rollPeriod(new Date("2026-09-11T00:00:00Z"), new Date("2026-10-11T00:00:00Z"), new Date("2026-12-12T00:00:00Z"));
    expect(r.rolled).toBe(true);
    expect(r.start.toISOString()).toBe("2026-12-11T00:00:00.000Z");
    expect(r.end.toISOString()).toBe("2027-01-11T00:00:00.000Z");
    expect(rollPeriod(new Date("2026-12-01Z"), new Date("2027-01-01Z"), new Date("2026-12-11Z")).rolled).toBe(false);
  });
  it("formats with spaces", () => {
    expect(formatCredits(2500)).toBe("2 500");
  });
});

const row = {
  user_id: "u1",
  monthly_allowance: 2500,
  balance: 1000,
  period_start: "2026-12-01T00:00:00.000Z",
  period_end: "2027-01-01T00:00:00.000Z",
};

describe("nextCreditsState", () => {
  it("resets the balance on a new month", () => {
    const n = nextCreditsState(row, 2500, new Date("2027-01-02T00:00:00Z"));
    expect(n).toEqual({ monthly_allowance: 2500, balance: 2500, period_start: "2027-01-01T00:00:00.000Z", period_end: "2027-02-01T00:00:00.000Z" });
  });
  it("shifts the balance when the plan allowance changes", () => {
    expect(nextCreditsState({ ...row, monthly_allowance: 100, balance: 40 }, 2500, new Date("2026-12-11Z"))?.balance).toBe(2440);
    expect(nextCreditsState({ ...row, balance: 100 }, 100, new Date("2026-12-11Z"))?.balance).toBe(0);
  });
  it("leaves an up-to-date row alone", () => {
    expect(nextCreditsState(row, 2500, new Date("2026-12-11Z"))).toBeNull();
  });
});

/** Мини-подделка клиента Supabase: profiles + user_credits + rpc. */
function fakeDb(opts: { paid?: boolean; credits?: typeof row | null; rpc?: { data: unknown; error: unknown } }) {
  const state = { credits: opts.credits ?? null, upserts: [] as unknown[], updates: [] as unknown[], rpcCalls: [] as unknown[] };
  const db = {
    from(table: string) {
      const q: Record<string, unknown> = {};
      const chain = () => q;
      q["select"] = chain;
      q["eq"] = chain;
      q["maybeSingle"] = async () => {
        if (table === "profiles") {
          return {
            data: opts.paid
              ? { subscription_status: "active", subscription_expires_at: new Date(Date.now() + 86_400_000).toISOString() }
              : { subscription_status: "none", subscription_expires_at: null },
            error: null,
          };
        }
        return { data: state.credits, error: null };
      };
      q["upsert"] = async (v: typeof row) => {
        state.upserts.push(v);
        state.credits = state.credits ?? v;
        return { error: null };
      };
      q["update"] = (v: unknown) => {
        state.updates.push(v);
        return { eq: () => ({ eq: async () => ({ error: null }) }) };
      };
      return q;
    },
    rpc: vi.fn(async (name: string, args: unknown) => {
      state.rpcCalls.push({ name, args });
      return opts.rpc ?? { data: 0, error: null };
    }),
  };
  return { db: db as never, state };
}

describe("creditPlanFor launch tiers", () => {
  const backings = "00000000-0000-4000-8000-000000000169";
  const full = "00000000-0000-4000-8000-000000000499";
  const contract = "00000000-0000-4000-8000-000000000111";
  function planDb(offerId: string | null) {
    return {
      from(table: string) {
        const q: Record<string, unknown> = {};
        const chain = () => q;
        q["select"] = chain;
        q["eq"] = chain;
        q["maybeSingle"] = async () => {
          if (table === "profiles") {
            return {
              data: {
                subscription_status: "active",
                subscription_expires_at: new Date(Date.now() + 86_400_000).toISOString(),
                lava_contract_id: contract,
              },
              error: null,
            };
          }
          return { data: offerId ? { offer_id: offerId } : null, error: null };
        };
        return q;
      },
    } as never;
  }
  it("gives Базовый the free credit pack and Полный доступ the paid pack", async () => {
    vi.stubEnv("LAVA_BACKINGS_OFFER_ID", backings);
    vi.stubEnv("LAVA_FULL_OFFER_ID", full);
    expect(await creditPlanFor(planDb(backings), "u1")).toBe("free");
    expect(await creditPlanFor(planDb(full), "u1")).toBe("paid");
    expect(await creditPlanFor(planDb(null), "u1")).toBe("paid");
    vi.unstubAllEnvs();
  });
});

describe("ensureUserCredits", () => {
  it("creates a row lazily with the plan allowance", async () => {
    const { db, state } = fakeDb({ paid: true });
    const s = await ensureUserCredits(db, "u1", new Date("2026-12-11T12:00:00Z"));
    expect(s.balance).toBe(2500);
    expect(s.allowance).toBe(2500);
    expect(state.upserts).toHaveLength(1);
  });
  it("free users get the free allowance", async () => {
    const { db } = fakeDb({ paid: false });
    expect((await ensureUserCredits(db, "u1")).allowance).toBe(PLAN_MONTHLY_CREDITS.free);
  });
  it("reads an existing row without writing", async () => {
    const { db, state } = fakeDb({ paid: true, credits: row });
    const s = await ensureUserCredits(db, "u1", new Date("2026-12-11Z"));
    expect(s.balance).toBe(1000);
    expect(state.updates).toHaveLength(0);
  });
});

describe("debitCredits", () => {
  it("debits atomically through the database function", async () => {
    const { db, state } = fakeDb({ paid: true, credits: row, rpc: { data: 990, error: null } });
    expect(await debitCredits(db, "u1", 10, "carousel")).toEqual({ ok: true, balance: 990 });
    expect(state.rpcCalls).toEqual([{ name: "debit_user_credits", args: { p_user_id: "u1", p_amount: 10, p_reason: "carousel" } }]);
  });
  it("reports insufficient balance", async () => {
    const { db } = fakeDb({ paid: true, credits: row, rpc: { data: null, error: null } });
    expect(await debitCredits(db, "u1", 5000, "video")).toEqual({ ok: false, reason: "insufficient" });
  });
  it("rejects bad amounts without touching the database", async () => {
    const { db, state } = fakeDb({ paid: true, credits: row });
    expect(await debitCredits(db, "u1", 0, "x")).toEqual({ ok: false, reason: "invalid" });
    expect(await debitCredits(db, "u1", 1.5, "x")).toEqual({ ok: false, reason: "invalid" });
    expect(state.rpcCalls).toHaveLength(0);
  });
  it("is called only from authorized billing modules (OKI billing and My Content generation)", async () => {
    const { execSync } = await import("node:child_process");
    const out = execSync("grep -rl 'debitCredits' src --include=*.ts --include=*.tsx || true").toString().trim().split("\n").filter(Boolean);
    expect(out.filter((f) => !f.includes("/test/") && !f.endsWith(".test.ts") && !f.endsWith("credits.server.ts")).sort()).toEqual(["src/lib/content.functions.ts", "src/lib/oki-billing.server.ts", "src/lib/yapping-drafts.server.ts"]);
  });
});
