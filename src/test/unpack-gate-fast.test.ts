import { describe, expect, it } from "vitest";
import { loadUnpackGateFast } from "@/lib/unpack.server";

type Res = { data?: unknown; error?: { code?: string; message?: string } | null; count?: number };

function fakeDb(tables: Record<string, Res>) {
  return {
    from(table: string) {
      const res = tables[table] ?? { data: null, error: null };
      const chain: Record<string, unknown> = {};
      const done = Promise.resolve({
        data: res.data ?? null,
        error: res.error ?? null,
        count: res.count ?? null,
      });
      for (const m of ["select", "eq"]) chain[m] = () => chain;
      chain["maybeSingle"] = () => done;
      chain["then"] = (a: (v: unknown) => unknown, b?: (e: unknown) => unknown) => done.then(a, b);
      return chain;
    },
  } as never;
}

const future = new Date(Date.now() + 86_400_000).toISOString();

describe("loadUnpackGateFast - те же флаги, что loadUnpackGate, одним заходом", () => {
  it("новый человек без чата и партий: экспресс не пройден, кабинет не открыт", async () => {
    const gate = await loadUnpackGateFast(
      "u",
      fakeDb({
        profiles: {
          data: {
            unpack_completed_at: null,
            unpack_profile: null,
            subscription_status: "none",
            subscription_expires_at: null,
          },
        },
        onboarding_chats: { data: null },
        reel_batches: { count: 0 },
      }),
    );
    expect(gate).toEqual({
      available: true,
      express: false,
      done: false,
      paid: false,
      complete: false,
    });
  });

  it("есть партии и активная подписка: экспресс пройден, оплачено", async () => {
    const gate = await loadUnpackGateFast(
      "u",
      fakeDb({
        profiles: {
          data: {
            unpack_completed_at: null,
            unpack_profile: null,
            subscription_status: "active",
            subscription_expires_at: future,
          },
        },
        onboarding_chats: { data: null },
        reel_batches: { count: 2 },
      }),
    );
    expect(gate).toMatchObject({ express: true, complete: true, paid: true, done: false });
  });

  it("сбой чтения чата - не закрываем кабинет", async () => {
    const gate = await loadUnpackGateFast(
      "u",
      fakeDb({
        profiles: { data: { subscription_status: "none", subscription_expires_at: null } },
        onboarding_chats: { error: { code: "500", message: "boom" } },
        reel_batches: { count: 0 },
      }),
    );
    expect(gate).toMatchObject({ express: true, complete: true });
  });

  it("нет колонок распаковки (до 0050): раздел недоступен", async () => {
    const gate = await loadUnpackGateFast(
      "u",
      fakeDb({
        profiles: {
          error: { code: "42703", message: "column unpack_completed_at does not exist" },
        },
        onboarding_chats: { data: null },
        reel_batches: { count: 0 },
      }),
    );
    expect(gate.available).toBe(false);
    expect(gate.done).toBe(false);
  });
});
