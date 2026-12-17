import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  createV2CreditUsageAdapter,
  runV2MeteredOperation,
  V2_METERED_KINDS,
  type V2UsageOperation,
  type V2UsageRpc,
} from "@/lib/billing-v2-credit-usage.server";

type Postgres = {
  exec(sql: string): Promise<unknown>;
  query<T>(sql: string, values?: unknown[]): Promise<{ rows: T[] }>;
  close(): Promise<void>;
};
const dbModule = process.env["XREELS_PGLITE_MODULE"];
const month = 30 * 86400_000;
const provider = "sandbox-credit-fixture";

describe.skipIf(!dbModule)(
  "v2 credit holds against a fake paid pack on isolated PostgreSQL",
  () => {
    let db: Postgres;
    let call: V2UsageRpc;
    beforeAll(async () => {
      const { PGlite } = (await import(/* @vite-ignore */ dbModule!)) as {
        PGlite: new () => Postgres;
      };
      db = new PGlite();
      await db.exec(`
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE ROLE service_role BYPASSRLS;
      CREATE SCHEMA auth;
      CREATE TABLE auth.users (id uuid PRIMARY KEY,email text NOT NULL);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS 'SELECT NULL::uuid';
    `);
      for (const migration of [
        "0000_subscription_profiles",
        "0098_billing_v2_storage",
        "0102_billing_v2_recurring",
        "0107_billing_v2_credit_usage",
      ]) {
        await db.exec(await readFile(`drizzle/migrations/${migration}.sql`, "utf8"));
      }
      call = async (name, args) => {
        try {
          const { rows } = await db.query<{ data: string }>(
            `SELECT public.${name}($1,$2,$3,$4,$5) AS data`,
            [
              args.p_user_id,
              args.p_operation_id,
              args.p_kind,
              args.p_fingerprint,
              "p_max" in args ? args.p_max : args.p_actual,
            ],
          );
          return { data: rows[0]?.data, error: null };
        } catch (e) {
          return { data: null, error: e };
        }
      };
    }, 30_000);
    afterAll(async () => db?.close());

    async function flags(enabled: boolean, usageEnabled: boolean) {
      await db.query(
        `
      INSERT INTO billing_v2_switch (enabled,usage_enabled) VALUES ($1,$2)
      ON CONFLICT(singleton) DO UPDATE SET enabled=EXCLUDED.enabled,usage_enabled=EXCLUDED.usage_enabled
    `,
        [enabled, usageEnabled],
      );
    }
    async function owner(plan: "free" | "basic" | "full" = "full", paidReceipt = true) {
      const userId = randomUUID();
      await db.query("INSERT INTO auth.users (id,email) VALUES ($1,$2)", [
        userId,
        `${userId}@example.invalid`,
      ]);
      await db.query("INSERT INTO billing_v2_accounts (user_id) VALUES ($1)", [userId]);
      if (plan === "free") return userId;
      const start = Date.now() - 3_000;
      const end = start + month;
      const contract = randomUUID();
      if (!paidReceipt) {
        await db.query(
          `
        UPDATE billing_v2_accounts SET plan='full',version=1,provider=$1,
          recurring_contract_id=$2,period_start_ms=$3,period_end_ms=$4,credit_grant=2500,credit_balance=2500
        WHERE user_id=$5
      `,
          [provider, contract, start, end, userId],
        );
        return userId;
      }
      const order = randomUUID();
      const offer = `sandbox-${plan}`;
      const amount = plan === "basic" ? 169_000 : 499_000;
      await db.query(
        `
      INSERT INTO billing_v2_intents (id,user_id,expected_version,kind,provider,provider_order_id,
        offer_id,target_plan,amount_kopecks,currency,period_start_ms,period_end_ms,paid_from_ms,paid_until_ms)
      VALUES ($1,$2,0,'start',$3,$1::uuid::text,$4,$5,$6,'RUB',$7,$8,$7,$8)
    `,
        [order, userId, provider, offer, plan, amount, start, end],
      );
      const payment = await db.query<{ data: string }>(
        `
      SELECT apply_billing_v2_verified_invoice($1,$2,$3,$4,$5,$6,$7,$8,'RUB',$9,$10,$11) AS data
    `,
        [
          order,
          provider,
          randomUUID(),
          order,
          userId,
          offer,
          contract,
          amount,
          start,
          end,
          start + 1000,
        ],
      );
      expect(payment.rows[0]?.data).toBe("applied");
      return userId;
    }
    const op = (userId: string, maxCredits = 30, kind: V2UsageOperation["kind"] = "oki_chat") => {
      const operationId = randomUUID();
      return {
        userId,
        operationId,
        kind,
        maxCredits,
        fingerprint: createHash("sha256").update(operationId).digest("hex"),
      };
    };
    const adapter = (enabled = true) =>
      createV2CreditUsageAdapter({ mode: "sandbox", enabled, rpc: call });
    async function balance(userId: string) {
      return (
        await db.query<{ credit_balance: number }>(
          "SELECT credit_balance FROM billing_v2_accounts WHERE user_id=$1",
          [userId],
        )
      ).rows[0]?.credit_balance;
    }
    async function usage(order: V2UsageOperation) {
      return (
        await db.query(
          "SELECT * FROM billing_v2_credit_operations WHERE user_id=$1 AND operation_id=$2",
          [order.userId, order.operationId],
        )
      ).rows[0];
    }

    it("fails closed at either switch without dispatching a provider", async () => {
      await flags(true, false);
      const order = op(await owner());
      const fake = vi.fn();
      expect(await runV2MeteredOperation(adapter(false), order, fake)).toEqual({
        kind: "disabled",
      });
      expect(await runV2MeteredOperation(adapter(), order, fake)).toEqual({ kind: "disabled" });
      expect(fake).not.toHaveBeenCalled();
      expect(await balance(order.userId)).toBe(2500);
      expect(await usage(order)).toBeUndefined();
    });

    it("reserves before a fake model call and releases exactly the unused part", async () => {
      await flags(true, true);
      const userId = await owner();
      for (const kind of V2_METERED_KINDS) {
        const before = await balance(userId);
        const order = op(userId, 20, kind);
        const fake = vi.fn(async () => {
          expect(await balance(userId)).toBe(before! - 20);
          return { kind: "completed", credits: 3, value: "fixture answer" } as const;
        });
        expect(await runV2MeteredOperation(adapter(), order, fake)).toMatchObject({
          kind: "completed",
          credits: 3,
        });
        expect(await usage(order)).toMatchObject({
          reserved: 20,
          charged: 3,
          credited_back: 17,
          kind,
        });
        expect(await balance(userId)).toBe(before! - 3);
        expect(await runV2MeteredOperation(adapter(), order, fake)).toEqual({ kind: "duplicate" });
        expect(fake).toHaveBeenCalledExactlyOnceWith(order.operationId);
      }
    });

    it("serializes reservations and never overdraws or re-dispatches", async () => {
      await flags(true, true);
      const userId = await owner();
      const a = op(userId, 2500);
      const b = op(userId, 2500);
      // One PGlite connection queues these requests; real multi-connection load is a staging gate.
      expect((await Promise.all([adapter().reserve(a), adapter().reserve(b)])).sort()).toEqual([
        "insufficient",
        "reserved",
      ]);
      const selected = (await usage(a)) ? a : b;
      expect(await balance(userId)).toBe(0);
      expect(await adapter().reserve(selected)).toBe("in_progress");
      expect(await adapter().reserve({ ...selected, kind: "mcp_hooks" })).toBe("conflict");
      expect(await adapter().reserve({ ...selected, fingerprint: "a".repeat(64) })).toBe(
        "conflict",
      );
      expect(await adapter().settle(selected, 21)).toBe("settled");
      expect(await adapter().settle(selected, 21)).toBe("duplicate");
      expect(await adapter().settle(selected, 22)).toBe("conflict");
      expect(await balance(userId)).toBe(2479);
    });

    it("never spends a legacy, free, basic or unverifiable balance", async () => {
      await flags(true, true);
      const unknown = op(randomUUID());
      const free = op(await owner("free"));
      const basic = op(await owner("basic"));
      const unverifiable = op(await owner("full", false));
      for (const p of [unknown, free, basic, unverifiable]) {
        expect(await adapter().reserve(p)).toBe("not_eligible");
        expect(await usage(p)).toBeUndefined();
      }
      const legacy = op(await owner());
      await db.query(
        "UPDATE profiles SET lava_contract_id=$1, subscription_status='active' WHERE user_id=$2",
        [randomUUID(), legacy.userId],
      );
      expect(await adapter().reserve(legacy)).toBe("legacy_conflict");
      expect(await balance(legacy.userId)).toBe(2500);
      expect(await adapter().reserve({ ...legacy, kind: "oki_memory" })).toBe("invalid");
    });

    it("settles only a proven non-start as zero; uncertain provider outcomes remain held", async () => {
      await flags(true, true);
      const user = await owner();
      const normal = op(user, 20);
      const fake = vi.fn(async () => ({ kind: "not_started" }) as const);
      expect(await runV2MeteredOperation(adapter(), normal, fake)).toEqual({ kind: "not_started" });
      expect(await balance(user)).toBe(2500);
      const uncertain = op(user, 20);
      const failed = vi.fn(async () => {
        throw new Error("transport lost");
      });
      expect(await runV2MeteredOperation(adapter(), uncertain, failed)).toEqual({
        kind: "reconciliation_required",
      });
      expect(await runV2MeteredOperation(adapter(), uncertain, failed)).toEqual({
        kind: "in_progress",
      });
      expect(failed).toHaveBeenCalledTimes(1);
      expect(await usage(uncertain)).toMatchObject({ charged: null, credited_back: null });
      expect(await balance(user)).toBe(2480);
    });

    it("a paid pack rotation never adds old unused credits to the new pack", async () => {
      await flags(true, true);
      const user = await owner();
      const order = op(user, 50);
      expect(await adapter().reserve(order)).toBe("reserved");
      // Fixture simulates an already committed renewal. Exact renewal RPC is covered separately.
      await db.query(
        `
      UPDATE billing_v2_accounts SET version=version+1,credit_balance=2500,period_start_ms=period_end_ms,
        period_end_ms=period_end_ms+$1 WHERE user_id=$2
    `,
        [month, user],
      );
      expect(await adapter().settle(order, 5)).toBe("settled");
      expect(await usage(order)).toMatchObject({ reserved: 50, charged: 5, credited_back: 0 });
      expect(await balance(user)).toBe(2500);
      expect(await adapter().settle(order, 5)).toBe("duplicate");
      expect(await adapter().reserve(order)).toBe("duplicate");
    });

    it("rolls back both effects on database failure and keeps the RPC server-only", async () => {
      await flags(true, true);
      const order = op(await owner());
      await db.exec("SET ROLE authenticated");
      try {
        expect(await adapter().reserve(order)).toBe("storage_unavailable");
        await expect(db.query("SELECT * FROM billing_v2_credit_operations")).rejects.toThrow(
          /permission denied/i,
        );
      } finally {
        await db.exec("RESET ROLE");
      }
      await db.exec(`
      CREATE FUNCTION fail_usage_balance_update() RETURNS trigger LANGUAGE plpgsql
      AS $$ BEGIN RAISE EXCEPTION 'fixture rollback'; END; $$;
      CREATE TRIGGER fixture_fail_usage_balance BEFORE UPDATE ON billing_v2_accounts
      FOR EACH ROW EXECUTE FUNCTION fail_usage_balance_update();
    `);
      try {
        expect(await adapter().reserve(order)).toBe("storage_unavailable");
        expect(await balance(order.userId)).toBe(2500);
        expect(await usage(order)).toBeUndefined();
      } finally {
        await db.exec("DROP TRIGGER fixture_fail_usage_balance ON billing_v2_accounts");
      }
      expect(await adapter().reserve(order)).toBe("reserved");
      await db.exec(`
      CREATE TRIGGER fixture_fail_usage_balance BEFORE UPDATE ON billing_v2_accounts
      FOR EACH ROW EXECUTE FUNCTION fail_usage_balance_update();
    `);
      try {
        expect(await adapter().settle(order, 2)).toBe("storage_unavailable");
        expect(await usage(order)).toMatchObject({ charged: null, credited_back: null });
        expect(await balance(order.userId)).toBe(2470);
      } finally {
        await db.exec("DROP TRIGGER fixture_fail_usage_balance ON billing_v2_accounts");
      }
      await flags(true, false);
      expect(await adapter().settle(order, 2)).toBe("settled"); // operational pause permits reconciliation
      expect(await usage(order)).toMatchObject({ charged: 2, credited_back: 28 });
      expect(await balance(order.userId)).toBe(2498);
    });
  },
);
