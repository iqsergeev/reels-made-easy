import { describe, expect, it, vi } from "vitest";
import { contentCost, contentModel, contentUnitCost } from "@/lib/content-models";
import { runLiveContentGeneration } from "@/lib/content.functions";
import { markFailedAndRefund } from "@/lib/content-generation.server";
import { refundCredits } from "@/lib/credits.server";

describe("contentCost / contentUnitCost", () => {
  it("computes image cost with size and count", () => {
    const model = contentModel("nano-banana-2");
    expect(contentUnitCost(model, { size: "1K", count: 3 })).toBe(8);
    expect(contentCost(model, { size: "1K", count: 3 })).toBe(24);
    expect(contentCost(model, { size: "2K", count: 2 })).toBe(24);
  });

  it("computes video cost with duration, quality and sound", () => {
    const muse = contentModel("muse-video-2");
    expect(contentCost(muse, { duration: 6, quality: "720p", sound: true })).toBe(36);
    const pro = contentModel("seedance-2-pro");
    expect(contentCost(pro, { duration: 5, quality: "720p", sound: true })).toBe(205);
    expect(contentCost(pro, { duration: 5, quality: "1080p", sound: true })).toBe(510);
  });

  it("computes avatar cost", () => {
    const avatar = contentModel("kling-avatar");
    expect(contentCost(avatar, {})).toBe(303); // 10.1 x 30 с, если длина речи неизвестна
    expect(contentCost(avatar, { speechSeconds: 12.4 })).toBe(126); // ceil(10.1 x 12.4)
  });
});

describe("runLiveContentGeneration (debit & immediate refund)", () => {
  const model = contentModel("nano-banana-2");

  it("debits totalCost before creating tasks and stores _credits_charged in DB params", async () => {
    const debit = vi.fn(async () => ({ ok: true as const, balance: 90 }));
    const refund = vi.fn(async () => ({ ok: true as const, balance: 100 }));
    const createTask = vi.fn(async () => ({ ok: true as const, taskId: "task-1" }));
    const inserted: Record<string, unknown>[] = [];
    const insertRow = vi.fn(async (row: {
      user_id: string;
      kind: string;
      model: string;
      prompt: string;
      params: Record<string, unknown>;
      status: "processing";
      aspect: string;
      task_id: string;
    }) => {
      inserted.push(row.params);
      return {
        data: {
          id: "gen-" + inserted.length,
          kind: row.kind,
          model: row.model,
          prompt: row.prompt,
          params: row.params,
          status: row.status,
          file_path: null,
          aspect: row.aspect,
          hidden: false,
          created_at: "2026-12-22T10:00:00.000Z",
          task_id: row.task_id,
        },
        error: null,
      };
    });
    const poll = vi.fn();

    const res = await runLiveContentGeneration(
      { userId: "u1", model, prompt: "cat", aspect: "4:5", params: { size: "1K", count: 2 }, want: 2 },
      { debit, refund, createTask, insertRow, poll },
    );

    expect(debit).toHaveBeenCalledWith("u1", 16, "content:nano-banana-2:2");
    expect(refund).not.toHaveBeenCalled();
    expect(createTask).toHaveBeenCalledTimes(2);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.creditsBalance).toBe(90);
      expect(res.items).toHaveLength(2);
      // Internal billing keys are stored in DB but stripped from client item
      expect(inserted[0]?.["_credits_charged"]).toBe(8);
      expect(inserted[0]?.["_credits_refunded"]).toBe(false);
      expect(res.item.params["_credits_charged"]).toBeUndefined();
    }
  });

  it("blocks generation on insufficient credits without calling provider", async () => {
    const debit = vi.fn(async () => ({ ok: false as const, reason: "insufficient" as const }));
    const refund = vi.fn();
    const createTask = vi.fn();
    const insertRow = vi.fn();
    const poll = vi.fn();

    const res = await runLiveContentGeneration(
      { userId: "u1", model, prompt: "cat", aspect: "4:5", params: { size: "1K", count: 1 }, want: 1 },
      { debit, refund, createTask, insertRow, poll },
    );

    expect(res).toEqual({ ok: false, error: "insufficient_credits", cost: 8 });
    expect(createTask).not.toHaveBeenCalled();
    expect(insertRow).not.toHaveBeenCalled();
    expect(refund).not.toHaveBeenCalled();
  });

  it("refunds full amount if provider fails immediately", async () => {
    const debit = vi.fn(async () => ({ ok: true as const, balance: 95 }));
    const refund = vi.fn(async () => ({ ok: true as const, balance: 100 }));
    const createTask = vi.fn(async () => ({ ok: false as const, error: "unavailable", message: "down" }));
    const insertRow = vi.fn();
    const poll = vi.fn();

    const res = await runLiveContentGeneration(
      { userId: "u1", model, prompt: "cat", aspect: "4:5", params: { size: "1K", count: 1 }, want: 1 },
      { debit, refund, createTask, insertRow, poll },
    );

    expect(res).toEqual({ ok: false, error: "unavailable", creditsBalance: 100 });
    expect(refund).toHaveBeenCalledTimes(1);
    expect(refund).toHaveBeenCalledWith("u1", 8, "content_start_refund:nano-banana-2");
  });

  it("refunds only uncreated items when batch partially fails", async () => {
    const debit = vi.fn(async () => ({ ok: true as const, balance: 85 }));
    const refund = vi.fn(async () => ({ ok: true as const, balance: 95 }));
    let calls = 0;
    const createTask = vi.fn(async () => {
      calls += 1;
      return calls === 1 ? { ok: true as const, taskId: "t1" } : { ok: false as const, error: "busy" };
    });
    const insertRow = vi.fn(async (row: {
      user_id: string;
      kind: string;
      model: string;
      prompt: string;
      params: Record<string, unknown>;
      status: "processing";
      aspect: string;
      task_id: string;
    }) => ({
      data: {
        id: "gen-1",
        kind: row.kind,
        model: row.model,
        prompt: row.prompt,
        params: row.params,
        status: row.status,
        file_path: null,
        aspect: row.aspect,
        hidden: false,
        created_at: "2026-12-22T10:00:00.000Z",
        task_id: row.task_id,
      },
      error: null,
    }));
    const poll = vi.fn();

    const res = await runLiveContentGeneration(
      { userId: "u1", model, prompt: "cat", aspect: "4:5", params: { size: "1K", count: 3 }, want: 3 },
      { debit, refund, createTask, insertRow, poll },
    );

    expect(res.ok).toBe(true);
    expect(refund).toHaveBeenCalledTimes(1);
    expect(refund).toHaveBeenCalledWith("u1", 16, "content_start_refund:nano-banana-2");
    if (res.ok) {
      expect(res.items).toHaveLength(1);
      expect(res.creditsBalance).toBe(95);
    }
  });
});

describe("markFailedAndRefund (idempotent polling refund)", () => {
  function makeMockDb(initial: { status: string; params: Record<string, unknown> }) {
    const state = { status: initial.status, params: { ...initial.params }, error: null as string | null };
    const db = {
      from: (table: string) => {
        if (table !== "generated_content") throw new Error("unexpected table " + table);
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { status: state.status, params: { ...state.params } }, error: null }),
            }),
          }),
          update: (patch: { status: string; error: string; params: Record<string, unknown> }) => ({
            eq: () => ({
              in: (_col: string, allowed: string[]) => ({
                select: async () => {
                  if (!allowed.includes(state.status)) return { data: [], error: null };
                  state.status = patch.status;
                  state.error = patch.error;
                  state.params = { ...patch.params };
                  return { data: [{ id: "row-1" }], error: null };
                },
              }),
            }),
          }),
        };
      },
    };
    return { db, state };
  }

  it("refunds credits once on failed and is strictly idempotent on repeated calls", async () => {
    const { db, state } = makeMockDb({
      status: "processing",
      params: { duration: 6, _credits_charged: 29, _credits_refunded: false },
    });
    const refund = vi.fn(async () => ({ ok: true, balance: 2500 }));

    const first = await markFailedAndRefund(db as never, { id: "row-1", user_id: "u1" }, "provider error", refund);
    const second = await markFailedAndRefund(db as never, { id: "row-1", user_id: "u1" }, "provider error", refund);

    expect(first).toEqual({ failed: true, refunded: 29 });
    expect(second).toEqual({ failed: false, refunded: 0 });
    expect(refund).toHaveBeenCalledTimes(1);
    expect(refund).toHaveBeenCalledWith("u1", 29, "content_refund:row-1");
    expect(state.status).toBe("failed");
    expect(state.params["_credits_refunded"]).toBe(true);
  });

  it("does not refund when already marked _credits_refunded", async () => {
    const { db } = makeMockDb({
      status: "processing",
      params: { _credits_charged: 29, _credits_refunded: true },
    });
    const refund = vi.fn(async () => ({ ok: true, balance: 2500 }));

    const res = await markFailedAndRefund(db as never, { id: "row-1", user_id: "u1" }, "timeout", refund);
    expect(res).toEqual({ failed: true, refunded: 0 });
    expect(refund).not.toHaveBeenCalled();
  });
});

describe("refundCredits (credits.server.ts)", () => {
  it("adds balance back and writes positive delta to credit_ledger", async () => {
    let balance = 2471;
    const ledger: Record<string, unknown>[] = [];
    const periodEnd = new Date(Date.now() + 86_400_000 * 10).toISOString();
    const periodStart = new Date(Date.now() - 86_400_000).toISOString();

    const db = {
      from: (table: string) => {
        if (table === "profiles") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { subscription_status: "active", subscription_expires_at: periodEnd, lava_contract_id: null },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === "user_credits") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { user_id: "u1", monthly_allowance: 2500, balance, period_start: periodStart, period_end: periodEnd },
                  error: null,
                }),
              }),
            }),
            update: (patch: { balance: number }) => ({
              eq: () => ({
                eq: (_col: string, expected: number) => ({
                  select: () => ({
                    maybeSingle: async () => {
                      if (balance !== expected) return { data: null, error: null };
                      balance = patch.balance;
                      return { data: { balance }, error: null };
                    },
                  }),
                }),
              }),
            }),
          };
        }
        if (table === "credit_ledger") {
          return {
            insert: async (row: Record<string, unknown>) => {
              ledger.push(row);
              return { error: null };
            },
          };
        }
        throw new Error("unexpected table " + table);
      },
    };

    const res = await refundCredits(db as never, "u1", 29, "content_refund:row-1");
    expect(res).toEqual({ ok: true, balance: 2500 });
    expect(balance).toBe(2500);
    expect(ledger).toHaveLength(1);
    expect(ledger[0]).toMatchObject({ user_id: "u1", delta: 29, reason: "content_refund:row-1", balance_after: 2500 });
  });
});
