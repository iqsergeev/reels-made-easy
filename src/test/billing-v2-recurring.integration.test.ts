import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  createBillingV2Recurring,
  type BillingV2RecurringRpc,
} from "@/lib/billing-v2-recurring.server";

type Postgres = {
  exec(sql: string): Promise<unknown>;
  query<T>(sql: string, values?: unknown[]): Promise<{ rows: T[] }>;
  close(): Promise<void>;
};
type PaidPlan = "basic" | "full";
const dbModule = process.env["XREELS_PGLITE_MODULE"];
const providerName = "sandbox-local";
const key = "test-only-recurring-secret-no-prod-permission";
const firstOffer = (plan: PaidPlan) => `confirmed-rub-${plan}`;
const price = (plan: PaidPlan) => (plan === "full" ? 499_000 : 169_000);
const MONTH = 30 * 86_400_000;

describe.skipIf(!dbModule)(
  "v2 fake-provider renewal/cancellation plus exact monthly PostgreSQL ledger",
  () => {
    let db: Postgres;
    let call: BillingV2RecurringRpc;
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
      ]) {
        await db.exec(await readFile(`drizzle/migrations/${migration}.sql`, "utf8"));
      }
      call = async (...[operation, args]) => {
        let result: { rows: { data: unknown }[] };
        switch (operation) {
          case "record_billing_v2_verified_renewal":
            result = await db.query(
              "SELECT public.record_billing_v2_verified_renewal($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) AS data",
              [
                args.p_provider,
                args.p_contract,
                args.p_payment_id,
                args.p_offer_id,
                args.p_amount,
                args.p_currency,
                args.p_start,
                args.p_end,
                args.p_paid_at,
                args.p_invoice_ref,
              ],
            );
            break;
          case "record_billing_v2_verified_cancellation":
            result = await db.query(
              "SELECT public.record_billing_v2_verified_cancellation($1,$2,$3,$4) AS data",
              [args.p_provider, args.p_contract, args.p_cancelled_at, args.p_paid_through],
            );
            break;
          case "finalize_billing_v2_renewal":
            result = await db.query("SELECT public.finalize_billing_v2_renewal($1,$2) AS data", [
              args.p_provider,
              args.p_contract,
            ]);
            break;
          case "get_billing_v2_recurring_access":
            result = await db.query("SELECT public.get_billing_v2_recurring_access($1) AS data", [
              args.p_user_id,
            ]);
            break;
        }
        return { data: result.rows[0]?.data, error: null };
      };
    }, 30_000);
    afterAll(async () => db?.close());

    async function enable() {
      await db.exec(`INSERT INTO public.billing_v2_switch (enabled,recurring_enabled) VALUES(true,true)
      ON CONFLICT(singleton) DO UPDATE SET enabled=true,recurring_enabled=true`);
    }

    async function fixture(plan: PaidPlan = "full", expiresAtMs = Date.now() - 60_000) {
      const userId = randomUUID();
      const contractId = randomUUID();
      const firstIntentId = randomUUID();
      const firstPaymentId = randomUUID();
      const version = 1;
      const anchor = expiresAtMs - MONTH;
      const firstEnd = expiresAtMs;
      const start = anchor;
      const expiry = expiresAtMs;
      const nextEnd = expiry + MONTH;
      const offerId = firstOffer(plan);
      await db.query("INSERT INTO auth.users (id,email) VALUES ($1,$2)", [
        userId,
        `${userId}@example.invalid`,
      ]);
      await db.query(
        `INSERT INTO billing_v2_accounts
      (user_id,version,plan,provider,recurring_contract_id,period_start_ms,period_end_ms,credit_grant,credit_balance)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [
          userId,
          version,
          plan,
          providerName,
          contractId,
          start,
          expiry,
          plan === "full" ? 2500 : 0,
          plan === "full" ? 1137 : 0,
        ],
      );
      await db.query(
        `INSERT INTO billing_v2_intents
      (id,user_id,expected_version,kind,provider,provider_order_id,offer_id,target_plan,amount_kopecks,currency,
        period_start_ms,period_end_ms,paid_from_ms,paid_until_ms)
      VALUES ($1,$2,0,'start',$3,$4,$5,$6,$7,'RUB',$8,$9,$8,$9)`,
        [
          firstIntentId,
          userId,
          providerName,
          firstIntentId,
          offerId,
          plan,
          price(plan),
          anchor,
          firstEnd,
        ],
      );
      await db.query(
        `INSERT INTO billing_v2_receipts
      (provider,payment_id,intent_id,user_id,offer_id,recurring_contract_id,amount_kopecks,currency,
        paid_at_ms,period_start_ms,period_end_ms,applied_version,credit_grant)
      VALUES($1,$2,$3,$4,$5,$6,$7,'RUB',$8,$8,$9,1,$10)`,
        [
          providerName,
          firstPaymentId,
          firstIntentId,
          userId,
          offerId,
          contractId,
          price(plan),
          anchor,
          firstEnd,
          plan === "full" ? 2500 : 0,
        ],
      );
      return {
        userId,
        contractId,
        firstPaymentId,
        offerId,
        plan,
        expiry,
        nextEnd,
        start,
        anchor,
        version,
      };
    }
    type Owner = Awaited<ReturnType<typeof fixture>>;

    function stage(enabled = true) {
      const invoices = new Map<string, unknown>();
      const contracts = new Map<string, unknown>();
      const fetchInvoice = vi.fn(async (ref: string) => invoices.get(ref) ?? null);
      const fetchContract = vi.fn(async (ref: string) => contracts.get(ref) ?? null);
      const handler = createBillingV2Recurring({
        enabled,
        webhookKey: key,
        provider: { mode: "sandbox", name: providerName, fetchInvoice, fetchContract },
        rpc: call,
      });
      function makeInvoice(owner: Owner, override: Record<string, unknown> = {}) {
        const invoiceRef = randomUUID();
        const p = {
          invoiceRef,
          status: "paid",
          chargeKind: "renewal_monthly",
          contractId: owner.contractId,
          paymentId: randomUUID(),
          offerId: owner.offerId,
          amountKopecks: price(owner.plan),
          currency: "RUB",
          periodStartMs: owner.expiry,
          periodEndMs: owner.nextEnd,
          paidAtMs: Date.now() - 1,
        };
        invoices.set(invoiceRef, { ...p, ...override });
        return p;
      }
      function makeCancellation(owner: Owner, override: Record<string, unknown> = {}) {
        const ref = randomUUID();
        const p = {
          contractRef: ref,
          contractId: owner.contractId,
          renewalStatus: "cancelled",
          cancelledAtMs: Date.now() - 1,
          paidThroughMs: owner.expiry,
        };
        contracts.set(ref, { ...p, ...override });
        return p;
      }
      async function hook(body: unknown, secret: string = key) {
        const res = await handler.webhook(
          new Request("https://billing-sandbox.invalid/renewals", {
            method: "POST",
            headers: { "X-Api-Key": secret },
            body: JSON.stringify(body),
          }),
        );
        return { status: res.status, ...(await res.json()) };
      }
      const pay = (invoiceRef: string) =>
        hook({ eventType: "subscription.recurring.payment.success", invoiceId: invoiceRef });
      const cancel = (contractRef: string) =>
        hook({ eventType: "subscription.cancelled", contractRef });
      return {
        handler,
        pay,
        cancel,
        hook,
        makeInvoice,
        makeCancellation,
        invoices,
        contracts,
        fetchInvoice,
        fetchContract,
      };
    }
    async function receipts(owner: Owner) {
      return (
        await db.query(
          "SELECT payment_id,credit_grant FROM billing_v2_receipts WHERE user_id=$1 ORDER BY applied_version",
          [owner.userId],
        )
      ).rows;
    }
    async function waitTo(when: number) {
      await new Promise<void>((resolve) =>
        setTimeout(resolve, Math.max(0, when - Date.now() + 30)),
      );
    }

    it("uses explicit app and DB gates; no omitted flags perform a change", async () => {
      const owner = await fixture();
      const off = stage(false);
      expect(await off.pay(randomUUID())).toEqual({ status: 503, result: "disabled" });
      expect(off.fetchInvoice).not.toHaveBeenCalled();
      const on = stage();
      expect(await on.pay(on.makeInvoice(owner).invoiceRef)).toEqual({
        status: 503,
        result: "disabled",
      });
      expect(await on.handler.accessForVerifiedUser(owner.userId)).toEqual({ state: "disabled" });
      expect(await receipts(owner)).toHaveLength(1);
    });

    it.each(["basic", "full"] as const)(
      "replaces the monthly %s package exactly once, independent of browser return",
      async (plan) => {
        await enable();
        const owner = await fixture(plan);
        const s = stage();
        expect(await s.handler.accessForVerifiedUser(owner.userId)).toMatchObject({
          state: "expired",
          plan: "free",
          credits: 0,
        });
        const p = s.makeInvoice(owner);
        // Buyer closes checkout before a browser return. Now only the provider sends an authenticated event.
        const abandoned = new AbortController();
        const returnPage = new Request("https://client.invalid/cabinet?payment=success", {
          signal: abandoned.signal,
        });
        abandoned.abort();
        expect(returnPage.signal.aborted).toBe(true);
        expect(
          await s.hook({
            eventType: "subscription.recurring.payment.success",
            invoiceId: p.invoiceRef,
            amountKopecks: 1,
            currency: "USD",
            userId: randomUUID(),
          }),
        ).toEqual({ status: 200, result: "applied" });
        expect(await s.handler.accessForVerifiedUser(owner.userId)).toEqual({
          state: "active",
          plan,
          credits: plan === "full" ? 2500 : 0,
          expiresAtMs: owner.nextEnd,
        });
        if (plan === "full")
          await db.query("UPDATE billing_v2_accounts SET credit_balance=1333 WHERE user_id=$1", [
            owner.userId,
          ]);
        const alias = randomUUID();
        s.invoices.set(alias, { ...p, invoiceRef: alias });
        expect(await s.hook({ event_type: "invoice.renewal.paid", contractId: alias })).toEqual({
          status: 409,
          result: "conflict",
        });
        expect(await s.pay(p.invoiceRef)).toEqual({ status: 200, result: "duplicate" });
        expect(await receipts(owner)).toEqual([
          { payment_id: owner.firstPaymentId, credit_grant: plan === "full" ? 2500 : 0 },
          { payment_id: p.paymentId, credit_grant: plan === "full" ? 2500 : 0 },
        ]);
        expect(await s.handler.accessForVerifiedUser(owner.userId)).toMatchObject({
          credits: plan === "full" ? 1333 : 0,
        });
      },
    );

    it("persists an early paid receipt but releases no new credits until the due date", async () => {
      await enable();
      const owner = await fixture("full", Date.now() + 1500);
      const s = stage();
      const p = s.makeInvoice(owner);
      expect(await s.pay(p.invoiceRef)).toEqual({ status: 202, result: "pending" });
      expect(await s.handler.finalizeKnownContract(owner.contractId)).toBe("pending");
      expect(await s.handler.accessForVerifiedUser(owner.userId)).toMatchObject({
        state: "active",
        credits: 1137,
      });
      expect(await receipts(owner)).toHaveLength(1);
      expect(
        (
          await db.query("SELECT payment_id FROM billing_v2_renewal_inbox WHERE payment_id=$1", [
            p.paymentId,
          ])
        ).rows,
      ).toEqual([{ payment_id: p.paymentId }]);

      await waitTo(owner.expiry);
      // On a restart, no original webhook or provider credentials/reads are needed by the finalizer.
      const restarted = stage();
      expect(await restarted.handler.finalizeKnownContract(owner.contractId)).toBe("applied");
      expect(restarted.fetchInvoice).not.toHaveBeenCalled();
      expect(await restarted.handler.finalizeKnownContract(owner.contractId)).toBe("no_pending");
      expect(await s.pay(p.invoiceRef)).toEqual({ status: 200, result: "duplicate" });
      expect(await restarted.handler.accessForVerifiedUser(owner.userId)).toMatchObject({
        credits: 2500,
      });
    });

    it("rejects out-of-order periods and new stale charges before applying the next verified interval", async () => {
      await enable();
      const owner = await fixture();
      const s = stage();
      const future = s.makeInvoice(owner, {
        periodStartMs: owner.nextEnd,
        periodEndMs: owner.nextEnd + MONTH,
      });
      expect(await s.pay(future.invoiceRef)).toEqual({ status: 503, result: "out_of_order" });
      expect(await receipts(owner)).toHaveLength(1);
      expect(
        (
          await db.query("SELECT payment_id FROM billing_v2_renewal_inbox WHERE payment_id=$1", [
            future.paymentId,
          ])
        ).rows,
      ).toHaveLength(0);
      expect(await s.pay(s.makeInvoice(owner).invoiceRef)).toEqual({
        status: 200,
        result: "applied",
      });
      expect(await s.pay(s.makeInvoice(owner).invoiceRef)).toEqual({
        status: 409,
        result: "stale",
      });
      expect(await s.pay(future.invoiceRef)).toEqual({ status: 202, result: "pending" });
      expect(await receipts(owner)).toHaveLength(2);
    });

    it("does not round or replace an incompatible provider interval with the staged monthly formula", async () => {
      await enable();
      const owner = await fixture("full");
      const s = stage();
      const payment = s.makeInvoice(owner, { periodEndMs: owner.nextEnd + 86_400_000 });
      expect(await s.pay(payment.invoiceRef)).toEqual({ status: 422, result: "unverified" });
      expect(
        (
          await db.query(
            "SELECT period_end_ms,credit_balance FROM billing_v2_accounts WHERE user_id=$1",
            [owner.userId],
          )
        ).rows,
      ).toEqual([{ period_end_ms: owner.expiry, credit_balance: 1137 }]);
      expect(
        (
          await db.query(
            "SELECT payment_id FROM billing_v2_renewal_inbox WHERE recurring_contract_id=$1",
            [owner.contractId],
          )
        ).rows,
      ).toEqual([]);
    });

    it("only accepts distinct authorized events backed by matched recurring paid amount/offer/state", async () => {
      await enable();
      const owner = await fixture("basic");
      const s = stage();
      expect(
        await s.hook(
          { eventType: "subscription.recurring.payment.success", invoiceId: randomUUID() },
          "wrong",
        ),
      ).toEqual({ status: 401, result: "unauthenticated" });
      expect(s.fetchInvoice).not.toHaveBeenCalled();
      expect(
        await s.hook({ eventType: "invoice.renewal.paid", invoiceId: "a", contractId: "b" }),
      ).toEqual({ status: 400, result: "ambiguous_event" });
      for (const info of [
        { status: "pending" },
        { status: "refunded" },
        { chargeKind: "initial_monthly" },
        { currency: "USD" },
        { amountKopecks: "169000" },
        { invoiceRef: randomUUID() },
        { paidAtMs: Date.now() + 60_000 },
        { contractId: randomUUID() },
        { offerId: firstOffer("full") },
        { amountKopecks: 499_000 },
        { periodEndMs: owner.nextEnd - 1 },
      ]) {
        const settled = await s.pay(s.makeInvoice(owner, info).invoiceRef);
        expect(settled.status, JSON.stringify(info)).toBeGreaterThanOrEqual(400);
      }
      for (const eventType of ["payment.refunded", "subscription.upgraded", "payment.success"]) {
        expect(await s.hook({ eventType, contractId: owner.contractId })).toEqual({
          status: 202,
          result: "ignored",
        });
      }
      expect(await receipts(owner)).toHaveLength(1);
    });

    it("keeps the paid term after verified cancellation, then expires with zero usable credits", async () => {
      await enable();
      const owner = await fixture("full", Date.now() + 1400);
      const s = stage();
      const p = s.makeCancellation(owner);
      expect(
        await s.cancel(s.makeCancellation(owner, { renewalStatus: "active" }).contractRef),
      ).toEqual({ status: 422, result: "unverified" });
      expect(await s.cancel(p.contractRef)).toEqual({ status: 200, result: "cancelled" });
      expect(await s.cancel(p.contractRef)).toEqual({ status: 200, result: "duplicate" });
      expect(await s.handler.accessForVerifiedUser(owner.userId)).toEqual({
        state: "ending",
        plan: "full",
        credits: 1137,
        expiresAtMs: owner.expiry,
      });
      const mispaid = s.makeInvoice(owner, { paidAtMs: p.cancelledAtMs });
      expect(await s.pay(mispaid.invoiceRef)).toEqual({ status: 409, result: "conflict" });
      await waitTo(owner.expiry);
      expect(await s.handler.accessForVerifiedUser(owner.userId)).toEqual({
        state: "expired",
        plan: "free",
        credits: 0,
        expiresAtMs: owner.expiry,
      });
      expect(await receipts(owner)).toHaveLength(1);
    });

    it("honors paid-in-advance cancellation across the boundary without granting before it", async () => {
      await enable();
      const owner = await fixture("full", Date.now() + 1800);
      const s = stage();
      const p = s.makeInvoice(owner);
      expect(await s.pay(p.invoiceRef)).toEqual({ status: 202, result: "pending" });
      const c = s.makeCancellation(owner, { paidThroughMs: owner.nextEnd });
      expect(await s.cancel(c.contractRef)).toEqual({ status: 200, result: "cancelled" });
      expect(await s.handler.accessForVerifiedUser(owner.userId)).toMatchObject({
        state: "ending",
        credits: 1137,
        expiresAtMs: owner.expiry,
      });
      expect(await receipts(owner)).toHaveLength(1);
      await waitTo(owner.expiry);
      expect(await s.handler.finalizeKnownContract(owner.contractId)).toBe("applied");
      expect(await s.handler.accessForVerifiedUser(owner.userId)).toMatchObject({
        state: "ending",
        credits: 2500,
        expiresAtMs: owner.nextEnd,
      });
      expect(await receipts(owner)).toHaveLength(2);
    });

    it("does not grant access from cancellation's future expiry; reconciles payment first and rejects stale cancellation", async () => {
      await enable();
      const owner = await fixture();
      const s = stage();
      const cancelled = s.makeCancellation(owner, { paidThroughMs: owner.nextEnd });
      expect(await s.cancel(cancelled.contractRef)).toEqual({
        status: 503,
        result: "out_of_order",
      });
      expect(await s.handler.accessForVerifiedUser(owner.userId)).toMatchObject({
        state: "expired",
        credits: 0,
      });
      const pay = s.makeInvoice(owner, { paidAtMs: cancelled.cancelledAtMs - 1 });
      expect(await s.pay(pay.invoiceRef)).toEqual({ status: 200, result: "applied" });
      expect(await s.cancel(s.makeCancellation(owner).contractRef)).toEqual({
        status: 409,
        result: "stale",
      });
      expect(await s.cancel(cancelled.contractRef)).toEqual({ status: 200, result: "cancelled" });
      expect(await s.handler.accessForVerifiedUser(owner.userId)).toMatchObject({
        state: "ending",
        credits: 2500,
        expiresAtMs: owner.nextEnd,
      });
      expect(await receipts(owner)).toHaveLength(2);
    });

    it("uses one receipt across repeated delivery and rejects a conflicting charge for the same term", async () => {
      await enable();
      const owner = await fixture();
      const s = stage();
      const a = s.makeInvoice(owner);
      const notifications = await Promise.all([
        s.pay(a.invoiceRef),
        s.pay(a.invoiceRef),
        s.pay(a.invoiceRef),
      ]);
      expect(notifications.map((x) => x.result).sort()).toEqual([
        "applied",
        "duplicate",
        "duplicate",
      ]);
      expect(
        await s.pay(s.makeInvoice(owner, { paymentId: owner.firstPaymentId }).invoiceRef),
      ).toEqual({ status: 409, result: "conflict" });
      expect(await receipts(owner)).toHaveLength(2);
    });

    it("does not overlap legacy or authorize client access to the lifecycle ledger", async () => {
      await enable();
      const owner = await fixture();
      await db.query(
        "UPDATE profiles SET subscription_status='cancelled',lava_contract_id=$1 WHERE user_id=$2",
        [randomUUID(), owner.userId],
      );
      const s = stage();
      expect(await s.pay(s.makeInvoice(owner).invoiceRef)).toEqual({
        status: 409,
        result: "legacy",
      });
      expect(await s.cancel(s.makeCancellation(owner).contractRef)).toEqual({
        status: 409,
        result: "legacy",
      });
      expect(await s.handler.accessForVerifiedUser(owner.userId)).toEqual({ state: "legacy" });
      expect(await receipts(owner)).toHaveLength(1);
      expect(
        (
          await db.query(`SELECT has_table_privilege('service_role','billing_v2_renewal_inbox','INSERT') AS write,
      has_function_privilege('authenticated','public.finalize_billing_v2_renewal(text,text)','EXECUTE') AS "client"`)
        ).rows,
      ).toEqual([{ write: false, client: false }]);
    });
  },
);
