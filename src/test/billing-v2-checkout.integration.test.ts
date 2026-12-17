import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  createBillingV2CheckoutHandlers,
  type BillingV2CheckoutDeps,
} from "@/lib/billing-v2-checkout.server";
import { resolveV2Rights } from "@/lib/billing-v2-policy";

type Postgres = {
  exec(sql: string): Promise<unknown>;
  query<T>(sql: string, values?: unknown[]): Promise<{ rows: T[] }>;
  close(): Promise<void>;
};
type OrderRequest = Parameters<BillingV2CheckoutDeps["provider"]["createInitialMonthlyOrder"]>[0];
const dbModule = process.env["XREELS_PGLITE_MODULE"];
const checkoutOrigin = "https://billing-sandbox.invalid";
const sandboxName = "sandbox-local";
const MONTH = 30 * 86_400_000;
const invoiceRefFor = (id: string) => "fixture-invoice:" + id;
const secret = "local-test-webhook-key-no-production-access";

describe.skipIf(!dbModule)("v2 HTTP contract + provider emulator + PG", () => {
  let db: Postgres;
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
      CREATE TABLE auth.users (id uuid PRIMARY KEY, email text NOT NULL);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS 'SELECT NULL::uuid';
    `);
    for (const migration of [
      "0000_subscription_profiles",
      "0098_billing_v2_storage",
      "0099_billing_v2_start_checkout",
    ]) {
      await db.exec(await readFile(`drizzle/migrations/${migration}.sql`, "utf8"));
    }
  }, 30_000);
  afterAll(async () => db?.close());

  async function enable() {
    await db.exec(`
      INSERT INTO public.billing_v2_switch (enabled) VALUES (true)
      ON CONFLICT (singleton) DO UPDATE SET enabled = true
    `);
  }
  async function accountFixture() {
    const id = randomUUID();
    await db.query("INSERT INTO auth.users (id,email) VALUES ($1,$2)", [
      id,
      `${id}@example.invalid`,
    ]);
    return id;
  }
  async function account(id: string) {
    return (await db.query("SELECT * FROM billing_v2_accounts WHERE user_id = $1", [id])).rows[0];
  }
  async function receipts(id: string) {
    return (await db.query("SELECT * FROM billing_v2_receipts WHERE user_id = $1", [id])).rows;
  }
  async function fixture(userId: string) {
    const orders = new Map<string, OrderRequest>();
    const invoiceByRef = new Map<string, unknown>();
    const mockProvider = {
      name: sandboxName,
      mode: "sandbox" as const,
      checkoutOrigin,
      offers: { basic: "monthly-1690-sandbox", full: "monthly-4990-sandbox" },
      createInitialMonthlyOrder: vi.fn(async (terms: OrderRequest) => {
        if (terms.idempotencyKey !== terms.providerOrderId)
          throw new Error("Missing order linkage");
        const saved = orders.get(terms.providerOrderId);
        if (saved && JSON.stringify(saved) !== JSON.stringify(terms))
          throw new Error("Modified immutable order");
        orders.set(terms.providerOrderId, terms);
        return {
          ...terms,
          invoiceRef: invoiceRefFor(terms.providerOrderId),
          paymentUrl: `${checkoutOrigin}/${terms.providerOrderId}`,
        };
      }),
      fetchInvoice: vi.fn(async (ref: string) => invoiceByRef.get(ref) ?? null),
    };
    let clockOverride: number | undefined;
    const reserve: BillingV2CheckoutDeps["reserve"] = async (_name, args) => {
      const result = await db.query<{ data: unknown }>(
        "SELECT public.reserve_billing_v2_start($1,$2,$3,$4,$5) AS data",
        [args.p_user_id, args.p_intent_id, args.p_provider, args.p_offer_id, args.p_target_plan],
      );
      return { data: result.rows[0]?.data, error: null };
    };
    const bind: BillingV2CheckoutDeps["bind"] = async (_name, args) => {
      const result = await db.query<{ data: unknown }>(
        "SELECT public.bind_billing_v2_start_invoice($1,$2,$3,$4,$5) AS data",
        [args.p_intent_id, args.p_user_id, args.p_provider, args.p_offer_id, args.p_invoice_ref],
      );
      return { data: result.rows[0]?.data, error: null };
    };
    const apply: BillingV2CheckoutDeps["apply"] = async (_name, args) => {
      const result = await db.query<{ data: unknown }>(
        "SELECT public.record_billing_v2_verified_start_invoice($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) AS data",
        [
          args.p_intent_id,
          args.p_provider,
          args.p_payment_id,
          args.p_provider_order_id,
          args.p_user_id,
          args.p_offer_id,
          args.p_recurring_contract_id,
          args.p_amount_kopecks,
          args.p_currency,
          args.p_period_start_ms,
          args.p_period_end_ms,
          args.p_paid_at_ms,
          args.p_invoice_ref,
        ],
      );
      return { data: result.rows[0]?.data, error: null };
    };
    const handler = createBillingV2CheckoutHandlers({
      provider: mockProvider,
      webhookKey: secret,
      enabled: true,
      // Signed auth is injected in a server; fixture simulates an already verified subject.
      authenticate: async () => userId,
      now: () => clockOverride ?? Date.now(),
      reserve,
      bind,
      apply,
      findIntent: async (name, orderId) => {
        const { rows } = await db.query<{ data: unknown }>(
          "SELECT to_jsonb(i) AS data FROM public.billing_v2_start_orders i WHERE provider=$1 AND provider_order_id=$2",
          [name, orderId],
        );
        return rows[0]?.data ?? null;
      },
    });
    function checkout(plan: "basic" | "full") {
      return handler.checkout(
        new Request("https://xreels.invalid/v2/checkout", {
          method: "POST",
          body: JSON.stringify({ plan }),
        }),
      );
    }
    function hook(body: unknown) {
      return handler.webhook(
        new Request("https://xreels.invalid/v2/webhook", {
          method: "POST",
          headers: { "X-Api-Key": secret },
          body: JSON.stringify(body),
        }),
      );
    }
    async function reserveOrder(plan: "basic" | "full") {
      const res = await checkout(plan);
      expect(res.status).toBe(200);
      const data = await res.json();
      const request = orders.get(data.orderId);
      expect(request).toBeDefined();
      return request!;
    }
    function createProof(
      order: OrderRequest,
      paidAtMs = Math.max(Date.now() - 1, order.expiresAtMs - 1800000),
    ) {
      const invoice = {
        status: "paid",
        invoiceRef: invoiceRefFor(order.providerOrderId),
        paymentId: randomUUID(),
        recurringContractId: randomUUID(),
        chargeKind: "initial_monthly",
        providerOrderId: order.providerOrderId,
        offerId: order.offerId,
        amountKopecks: order.amountKopecks,
        currency: order.currency,
        periodStartMs: paidAtMs,
        periodEndMs: paidAtMs + MONTH,
        paidAtMs,
      };
      invoiceByRef.set(invoice.invoiceRef, invoice);
      return invoice;
    }
    return {
      checkout,
      hook,
      reserveOrder,
      createProof,
      orders,
      invoiceByRef,
      mockProvider,
      simulateDate: (ms: number) => {
        clockOverride = ms;
      },
    };
  }

  it("leaves a fresh database disabled without enrolling a customer", async () => {
    const owner = await accountFixture();
    const f = await fixture(owner);
    expect(await (await f.checkout("basic")).json()).toEqual({ result: "disabled" });
    expect(await account(owner)).toBeUndefined();
    expect(f.mockProvider.createInitialMonthlyOrder).not.toHaveBeenCalled();
  });

  it.each([
    { target: "basic" as const, price: 169_000, credits: 0 },
    { target: "full" as const, price: 499_000, credits: 2500 },
  ])(
    "opens the $target plan only after a matched paid monthly invoice",
    async ({ target, price, credits }) => {
      await enable();
      const owner = await accountFixture();
      const f = await fixture(owner);
      const order = await f.reserveOrder(target);
      expect(order).toMatchObject({ amountKopecks: price, currency: "RUB", buyerId: owner });
      expect(order.offerId).toBe(f.mockProvider.offers[target]);
      expect(order).not.toHaveProperty("periodStartMs");
      expect(order).not.toHaveProperty("periodEndMs");
      const saved = await db.query(
        "SELECT invoice_ref,offer_id FROM billing_v2_start_orders WHERE user_id = $1",
        [owner],
      );
      expect(saved.rows[0]).toEqual({
        invoice_ref: invoiceRefFor(order.providerOrderId),
        offer_id: order.offerId,
      });
      expect(await account(owner)).toMatchObject({ plan: "free", credit_balance: 0 });
      expect(
        resolveV2Rights({ cohort: "v2", plan: "free" }, Date.now(), { successful: 0, reserved: 0 }),
      ).toMatchObject({ backedReels: 5, monthlyCreditCap: 0, showCreditBalance: false });
      expect(await receipts(owner)).toHaveLength(0);

      const proof = f.createProof(order);
      // Browser/callback amounts and identity cannot alter authoritative order terms.
      const notification = { eventType: "payment.success", invoiceId: proof.invoiceRef };
      expect(
        await (
          await f.hook({
            ...notification,
            currency: "USD",
            amountKopecks: 1,
            userId: randomUUID(),
            status: "paid",
          })
        ).json(),
      ).toEqual({ result: "applied" });
      expect(await account(owner)).toMatchObject({
        plan: target,
        credit_balance: credits,
        credit_grant: credits,
        version: 1,
        period_start_ms: proof.periodStartMs,
        period_end_ms: proof.periodEndMs,
      });
      expect(
        resolveV2Rights(
          {
            cohort: "v2",
            plan: target,
            period: { startMs: proof.periodStartMs, endMs: proof.periodEndMs },
          },
          Date.now(),
          { successful: 5, reserved: 0 },
        ),
      ).toMatchObject({ backedReels: "unlimited", monthlyCreditCap: credits });

      // A provider notification with a different reference to the same charge is not a second payment.
      const alias = randomUUID();
      f.invoiceByRef.set(alias, { ...proof, invoiceRef: alias });
      if (credits)
        await db.query("UPDATE billing_v2_accounts SET credit_balance = 1234 WHERE user_id=$1", [
          owner,
        ]);
      expect(
        await (await f.hook({ event_type: "invoice.paid", contractId: alias })).json(),
      ).toEqual({ result: "unverified" });
      expect(await (await f.hook(notification)).json()).toEqual({ result: "duplicate" });
      expect(await receipts(owner)).toHaveLength(1);
      expect(await account(owner)).toMatchObject({ credit_balance: credits ? 1234 : 0 });
      expect((await f.checkout(target)).status).toBe(409);
    },
  );

  it("reserves one transaction despite same-plan retries and rejects another plan", async () => {
    const owner = await accountFixture();
    const f = await fixture(owner);
    const responses = await Promise.all([
      f.checkout("full"),
      f.checkout("full"),
      f.checkout("full"),
    ]);
    const values = await Promise.all(responses.map((response) => response.json()));
    expect(responses.map((response) => response.status)).toEqual([200, 200, 200]);
    expect(new Set(values.map((value) => value.orderId)).size).toBe(1);
    expect(f.orders.size).toBe(1);
    expect(await (await f.checkout("basic")).json()).toEqual({ result: "conflict" });
    expect(await receipts(owner)).toHaveLength(0);
  });

  it("never applies the same provider charge to different account orders", async () => {
    const first = await accountFixture();
    const second = await accountFixture();
    const a = await fixture(first);
    const b = await fixture(second);
    const original = a.createProof(await a.reserveOrder("full"));
    const secondProof = b.createProof(await b.reserveOrder("full"));
    expect(
      await (await a.hook({ eventType: "payment.success", invoiceId: original.invoiceRef })).json(),
    ).toEqual({ result: "applied" });
    b.invoiceByRef.set(secondProof.invoiceRef, { ...secondProof, paymentId: original.paymentId });
    expect(
      await (
        await b.hook({ eventType: "payment.success", invoiceId: secondProof.invoiceRef })
      ).json(),
    ).toEqual({ result: "conflict" });
    expect(await receipts(first)).toHaveLength(1);
    expect(await receipts(second)).toHaveLength(0);
    expect(await account(second)).toMatchObject({ plan: "free", credit_balance: 0 });
  });

  it("rejects legacy accounts and preserves their contract", async () => {
    const owner = await accountFixture();
    const contract = randomUUID();
    await db.query(
      `UPDATE profiles SET subscription_status='cancelled', lava_contract_id=$1 WHERE user_id=$2`,
      [contract, owner],
    );
    const f = await fixture(owner);
    expect(await (await f.checkout("basic")).json()).toEqual({ result: "legacy" });
    expect(await account(owner)).toBeUndefined();
    expect(
      (await db.query("SELECT * FROM profiles WHERE user_id=$1", [owner])).rows[0],
    ).toMatchObject({ lava_contract_id: contract, subscription_status: "cancelled" });
    expect(f.mockProvider.createInitialMonthlyOrder).not.toHaveBeenCalled();
  });

  it("rejects unverified and mismatched proofs, including forged looks-like-paid raw notifications", async () => {
    const owner = await accountFixture();
    const f = await fixture(owner);
    const order = await f.reserveOrder("full");
    let proof = f.createProof(order);
    for (const mismatch of [
      { status: "pending" },
      { chargeKind: "renewal" },
      { paymentId: "" },
      { recurringContractId: "" },
      { amountKopecks: 169_000 },
      { amountKopecks: "499000" },
      { currency: "USD" },
      { currency: undefined },
      { offerId: f.mockProvider.offers.basic },
      { providerOrderId: randomUUID() },
      { periodStartMs: undefined },
      { periodEndMs: undefined },
      { periodStartMs: proof.periodStartMs + 1 },
      { periodEndMs: proof.periodEndMs - 1 },
      { paidAtMs: proof.periodStartMs - 1 },
      { paidAtMs: order.expiresAtMs },
      { paidAtMs: Date.now() + 60_000 },
      { invoiceRef: randomUUID() },
    ]) {
      f.invoiceByRef.set(proof.invoiceRef, { ...proof, ...mismatch });
      expect(
        (await f.hook({ eventType: "payment.success", invoiceId: proof.invoiceRef })).status,
        JSON.stringify(mismatch),
      ).toBe(422);
    }
    proof = f.createProof(order);
    f.invoiceByRef.delete(proof.invoiceRef);
    expect(
      (await f.hook({ ...proof, eventType: "payment.success", invoiceId: proof.invoiceRef }))
        .status,
    ).toBe(422);
    expect(await receipts(owner)).toHaveLength(0);
    expect(await account(owner)).toMatchObject({ plan: "free", credit_balance: 0 });
  });

  it("never returns an external redirect, wrong price, or incomplete order from provider", async () => {
    const owner = await accountFixture();
    const f = await fixture(owner);
    for (const mismatch of [
      { paymentUrl: "https://wrong-origin.invalid/pay" },
      { paymentUrl: `https://user@${new URL(checkoutOrigin).hostname}/pay` },
      { amountKopecks: undefined },
      { providerOrderId: randomUUID() },
      { offerId: f.mockProvider.offers.full },
      { expiresAtMs: 1 },
    ]) {
      f.mockProvider.createInitialMonthlyOrder.mockImplementationOnce(
        async (input) =>
          ({
            ...input,
            paymentUrl: `${checkoutOrigin}/example`,
            invoiceRef: invoiceRefFor(input.providerOrderId),
            ...mismatch,
          }) as OrderRequest & { paymentUrl: string; invoiceRef: string },
      );
      expect((await f.checkout("basic")).status).toBe(502);
    }
    expect(await receipts(owner)).toHaveLength(0);
  });

  it("rejects a charge at expiry, accepts a charge paid on time with a delayed callback, and never opens a second order", async () => {
    const owner = await accountFixture();
    const f = await fixture(owner);
    const order = await f.reserveOrder("full");
    const now = Date.now();
    // Independently simulate an intent that has passed its 30-minute checkout window.
    const elapsed = 45 * 60 * 1000;
    await db.query(
      `
      UPDATE billing_v2_start_orders SET checkout_created_ms=checkout_created_ms-$1,
        checkout_expires_ms=checkout_expires_ms-$1 WHERE provider_order_id=$2`,
      [elapsed, order.providerOrderId],
    );
    const oldOrder = {
      ...order,
      expiresAtMs: order.expiresAtMs - elapsed,
    };
    f.simulateDate(now);
    expect(await (await f.checkout("full")).json()).toEqual({ result: "expired" });
    expect(await (await f.checkout("basic")).json()).toEqual({ result: "expired" });
    expect(f.orders.size).toBe(1);
    const proof = f.createProof(oldOrder);
    expect(
      (await f.hook({ eventType: "payment.success", invoiceId: proof.invoiceRef })).status,
    ).toBe(422);
    const valid = f.createProof(oldOrder, oldOrder.expiresAtMs - 1);
    expect(
      await (await f.hook({ eventType: "payment.success", invoiceId: proof.invoiceRef })).json(),
    ).toEqual({ result: "applied" });
    expect(await account(owner)).toMatchObject({
      period_start_ms: valid.paidAtMs,
      period_end_ms: valid.paidAtMs + MONTH,
    });
    expect(await receipts(owner)).toHaveLength(1);
  });

  it("does not consume an order on transport failure; retries verify the same transaction", async () => {
    const owner = await accountFixture();
    const f = await fixture(owner);
    const order = await f.reserveOrder("full");
    const proof = f.createProof(order);
    f.mockProvider.fetchInvoice.mockRejectedValueOnce(new Error("network down"));
    const event = { eventType: "payment.success", invoiceId: proof.invoiceRef };
    expect((await f.hook(event)).status).toBe(503);
    expect(await receipts(owner)).toHaveLength(0);
    expect((await f.hook(event)).status).toBe(200);
    expect(await receipts(owner)).toHaveLength(1);
  });

  it("keeps intent reservation service-only and cannot mint starter credits", async () => {
    const result = (
      await db.query(`
      SELECT has_function_privilege('authenticated', 'public.reserve_billing_v2_start(uuid,uuid,text,text,text)', 'EXECUTE') AS "user",
        has_function_privilege('anon', 'public.reserve_billing_v2_start(uuid,uuid,text,text,text)', 'EXECUTE') AS anon,
        has_function_privilege('service_role', 'public.reserve_billing_v2_start(uuid,uuid,text,text,text)', 'EXECUTE') AS service
    `)
    ).rows[0];
    expect(result).toEqual({ user: false, anon: false, service: true });
    const owner = await accountFixture();
    const f = await fixture(owner);
    await f.reserveOrder("full");
    expect(await account(owner)).toMatchObject({
      plan: "free",
      credit_grant: 0,
      credit_balance: 0,
    });
  });
});
