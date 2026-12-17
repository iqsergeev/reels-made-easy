import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { quoteV2Upgrade } from "@/lib/billing-v2-policy";
import { applyV2Invoice } from "@/lib/billing-v2-storage.server";

type Postgres = {
  exec(sql: string): Promise<unknown>;
  query<T>(sql: string, values?: unknown[]): Promise<{ rows: T[] }>;
  close(): Promise<void>;
};
const dbModule = process.env["XREELS_PGLITE_MODULE"];
const day = 86_400_000;

describe.skipIf(!dbModule)("v2 billing migration on an isolated PostgreSQL engine", () => {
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
    for (const migration of ["0000_subscription_profiles", "0098_billing_v2_storage"]) {
      await db.exec(await readFile(`drizzle/migrations/${migration}.sql`, "utf8"));
    }
  }, 30_000);
  afterAll(async () => {
    await db?.close();
  });

  async function enable() {
    await db.exec(`
      INSERT INTO public.billing_v2_switch (enabled) VALUES (true)
      ON CONFLICT (singleton) DO UPDATE SET enabled = true
    `);
  }
  async function accountFixture(
    opts: { plan?: "free" | "basic" | "full"; startMs?: number; endMs?: number } = {},
  ) {
    const id = randomUUID();
    const contract = randomUUID();
    const plan = opts.plan ?? "free";
    const startMs = opts.startMs ?? Date.now() - 15 * day;
    const endMs = opts.endMs ?? startMs + 30 * day;
    await db.query("INSERT INTO auth.users (id,email) VALUES ($1,$2)", [
      id,
      `${id}@example.invalid`,
    ]);
    if (plan === "free") {
      await db.query("INSERT INTO billing_v2_accounts (user_id) VALUES ($1)", [id]);
    } else {
      await db.query(
        `
        INSERT INTO billing_v2_accounts
          (user_id,version,plan,provider,recurring_contract_id,period_start_ms,period_end_ms,credit_grant,credit_balance)
        VALUES ($1,1,$2,'test',$3,$4,$5,$6,$6)
      `,
        [id, plan, contract, startMs, endMs, plan === "full" ? 2500 : 0],
      );
    }
    return { id, contract, plan, startMs, endMs };
  }
  async function invoiceFixture(
    owner: Awaited<ReturnType<typeof accountFixture>>,
    opts: {
      kind?: "start" | "renewal" | "upgrade";
      plan?: "basic" | "full";
      startMs?: number;
      endMs?: number;
      fromMs?: number;
      untilMs?: number;
      amount?: number;
    } = {},
  ) {
    const invoice = {
      status: "paid",
      intentId: randomUUID(),
      provider: "test",
      paymentId: randomUUID(),
      providerOrderId: randomUUID(),
      offerId: randomUUID(),
      userId: owner.id,
      recurringContractId: owner.contract,
      amountKopecks: opts.amount ?? (opts.plan === "basic" ? 169_000 : 499_000),
      currency: "RUB",
      periodStartMs: opts.startMs ?? owner.startMs,
      periodEndMs: opts.endMs ?? owner.endMs,
      paidAtMs: Date.now() - 500,
    };
    await db.query(
      `
      INSERT INTO billing_v2_intents (
        id,user_id,expected_version,kind,provider,provider_order_id,offer_id,expected_contract_id,
        target_plan,amount_kopecks,currency,period_start_ms,period_end_ms,paid_from_ms,paid_until_ms
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
    `,
      [
        invoice.intentId,
        owner.id,
        owner.plan === "free" ? 0 : 1,
        opts.kind ?? "start",
        invoice.provider,
        invoice.providerOrderId,
        invoice.offerId,
        opts.kind === "renewal" || opts.kind === "upgrade" ? owner.contract : null,
        opts.plan ?? "full",
        invoice.amountKopecks,
        invoice.currency,
        invoice.periodStartMs,
        invoice.periodEndMs,
        opts.fromMs ?? invoice.periodStartMs,
        opts.untilMs ?? invoice.periodEndMs,
      ],
    );
    return invoice;
  }
  async function rpc(_name: string, args: Record<string, unknown>) {
    try {
      const result = await db.query<{ result: string }>(
        `
        SELECT public.apply_billing_v2_verified_invoice(
          $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12
        ) AS result
      `,
        [
          args["p_intent_id"],
          args["p_provider"],
          args["p_payment_id"],
          args["p_provider_order_id"],
          args["p_user_id"],
          args["p_offer_id"],
          args["p_recurring_contract_id"],
          args["p_amount_kopecks"],
          args["p_currency"],
          args["p_period_start_ms"],
          args["p_period_end_ms"],
          args["p_paid_at_ms"],
        ],
      );
      return { data: result.rows[0]?.result, error: null };
    } catch (error) {
      return { data: null, error };
    }
  }
  function apply(invoice: unknown, enabled = true) {
    return applyV2Invoice("provider-invoice", { enabled, verifyInvoice: async () => invoice, rpc });
  }
  async function account(id: string) {
    return (await db.query("SELECT * FROM billing_v2_accounts WHERE user_id = $1", [id])).rows[0];
  }
  async function receiptCount(id: string) {
    return (
      await db.query<{ count: number }>(
        "SELECT count(*)::int AS count FROM billing_v2_receipts WHERE user_id = $1",
        [id],
      )
    ).rows[0]?.count;
  }

  it("is off on a fresh migration even for a verified invoice", async () => {
    const owner = await accountFixture();
    expect(await apply(await invoiceFixture(owner))).toBe("disabled");
    expect(await receiptCount(owner.id)).toBe(0);
    expect(await account(owner.id)).toMatchObject({ plan: "free", credit_balance: 0 });
  });

  it("credits only one successful charge, never restores credits on a callback retry", async () => {
    await enable();
    const owner = await accountFixture();
    const invoice = await invoiceFixture(owner);
    expect(await apply(invoice)).toBe("applied");
    expect(await account(owner.id)).toMatchObject({
      plan: "full",
      credit_balance: 2500,
      version: 1,
    });
    await db.query("UPDATE billing_v2_accounts SET credit_balance = 2497 WHERE user_id = $1", [
      owner.id,
    ]);
    expect(await apply({ ...invoice })).toBe("duplicate");
    expect(await apply({ ...invoice, paidAtMs: invoice.paidAtMs - 1 })).toBe("conflict");
    expect(await apply({ ...invoice, paymentId: randomUUID() })).toBe("conflict");
    expect(await receiptCount(owner.id)).toBe(1);
    expect(await account(owner.id)).toMatchObject({ credit_balance: 2497, version: 1 });
  });

  it("rejects a wrong subject, provider, order, offer, amount, currency, term or payment window before granting credits", async () => {
    await enable();
    const owner = await accountFixture();
    const invoice = await invoiceFixture(owner);
    const cases = [
      { userId: randomUUID() },
      { provider: "wrong" },
      { providerOrderId: "wrong" },
      { offerId: "wrong" },
      { amountKopecks: 498_999 },
      { currency: "USD" },
      { periodStartMs: invoice.periodStartMs + 1000 },
      { periodEndMs: invoice.periodEndMs + 1000 },
      { paidAtMs: invoice.periodStartMs - 1000 },
    ];
    for (const patch of cases) {
      expect(await apply({ ...invoice, ...patch })).toBe(
        "currency" in patch ? "unverified" : "mismatch",
      );
    }
    const raw = await rpc("apply_billing_v2_verified_invoice", {
      p_intent_id: invoice.intentId,
      p_provider: invoice.provider,
      p_payment_id: invoice.paymentId,
      p_provider_order_id: invoice.providerOrderId,
      p_user_id: invoice.userId,
      p_offer_id: invoice.offerId,
      p_recurring_contract_id: invoice.recurringContractId,
      p_amount_kopecks: invoice.amountKopecks,
      p_currency: "USD",
      p_period_start_ms: invoice.periodStartMs,
      p_period_end_ms: invoice.periodEndMs,
      p_paid_at_ms: invoice.paidAtMs,
    });
    expect(raw.data).toBe("mismatch");
    expect(await receiptCount(owner.id)).toBe(0);
    expect(await account(owner.id)).toMatchObject({ plan: "free", credit_balance: 0, version: 0 });
  });

  it("rolls back a second receipt if another account owns the provider contract", async () => {
    await enable();
    const old = await accountFixture({ plan: "full" });
    const owner = await accountFixture();
    const invoice = await invoiceFixture(owner);
    expect(await apply({ ...invoice, recurringContractId: old.contract })).toBe("conflict");
    expect(await receiptCount(owner.id)).toBe(0);
    expect(await account(owner.id)).toMatchObject({ plan: "free", version: 0 });
    expect(await apply(invoice)).toBe("applied");
  });

  it("does not convert a legacy account even if an intent and v2 row were mistakenly created", async () => {
    await enable();
    const owner = await accountFixture();
    await db.query(
      `
      UPDATE profiles SET subscription_status = 'cancelled', lava_contract_id = $2 WHERE user_id = $1
    `,
      [owner.id, randomUUID()],
    );
    expect(await apply(await invoiceFixture(owner))).toBe("legacy");
    expect(await receiptCount(owner.id)).toBe(0);
    expect(await account(owner.id)).toMatchObject({ plan: "free", version: 0 });
  });

  it("reconciles multiple checkout intents without granting another package", async () => {
    await enable();
    const owner = await accountFixture();
    const first = await invoiceFixture(owner);
    const second = await invoiceFixture(owner);
    expect(await apply(first)).toBe("applied");
    expect(await apply(second)).toBe("conflict");
    const another = await accountFixture();
    const theirInvoice = await invoiceFixture(another);
    expect(await apply({ ...theirInvoice, paymentId: first.paymentId })).toBe("conflict");
    expect(await receiptCount(another.id)).toBe(0);
  });

  it("does not grant a correctly paid pro-rata upgrade without provider schedule evidence", async () => {
    await enable();
    const quotedAt = Date.now() - 2000;
    const old = await accountFixture({
      plan: "basic",
      startMs: quotedAt - 14 * day,
      endMs: quotedAt + 17 * day,
    });
    const quote = quoteV2Upgrade(
      {
        cohort: "v2",
        plan: "basic",
        period: { startMs: old.startMs, endMs: old.endMs },
      },
      quotedAt,
      quotedAt + 60_000,
    )!;
    const invoice = await invoiceFixture(old, {
      kind: "upgrade",
      fromMs: quotedAt,
      untilMs: quote.validUntilMs,
      amount: quote.amountKopecks,
    });
    expect(await apply({ ...invoice, recurringContractId: randomUUID() })).toBe("mismatch");
    expect(await apply(invoice)).toBe("upgrade_unavailable");
    expect(
      await apply({ ...invoice, nextOfferId: "spoofed-full", nextAmountKopecks: 499_000 }),
    ).toBe("upgrade_unavailable");
    expect(await account(old.id)).toMatchObject({
      plan: "basic",
      period_start_ms: old.startMs,
      period_end_ms: old.endMs,
      credit_balance: 0,
      recurring_contract_id: old.contract,
      version: 1,
    });
    expect(await receiptCount(old.id)).toBe(0);
  });

  it("defers a verified early renewal and renews only with the full price and fresh monthly package", async () => {
    await enable();
    const now = Date.now();
    const future = await accountFixture({
      plan: "full",
      startMs: now - 15 * day,
      endMs: now + 15 * day,
    });
    const invoice = await invoiceFixture(future, {
      kind: "renewal",
      startMs: future.endMs,
      endMs: future.endMs + 30 * day,
      fromMs: now - day,
    });
    expect(await apply(invoice)).toBe("not_yet_effective");
    expect(await receiptCount(future.id)).toBe(0);

    const previous = await accountFixture({
      plan: "full",
      startMs: now - 30 * day,
      endMs: now - 60_000,
    });
    await db.query("UPDATE billing_v2_accounts SET credit_balance = 23 WHERE user_id = $1", [
      previous.id,
    ]);
    const renewal = await invoiceFixture(previous, {
      kind: "renewal",
      startMs: previous.endMs,
      endMs: previous.endMs + 30 * day,
    });
    expect(await apply(renewal)).toBe("applied");
    expect(await account(previous.id)).toMatchObject({ credit_balance: 2500, version: 2 });
  });

  it("allows only service-role application and rejects mutating or truncating receipts", async () => {
    await enable();
    const owner = await accountFixture();
    const invoice = await invoiceFixture(owner);
    await db.exec("SET ROLE authenticated");
    try {
      expect(await apply(invoice)).toBe("storage_unavailable");
      await expect(db.query("SELECT * FROM billing_v2_accounts")).rejects.toThrow(
        /permission denied/i,
      );
    } finally {
      await db.exec("RESET ROLE");
    }
    await db.exec("SET ROLE service_role");
    try {
      expect(await apply(invoice)).toBe("applied");
      await expect(db.query("UPDATE billing_v2_accounts SET credit_balance = 0")).rejects.toThrow(
        /permission denied/i,
      );
    } finally {
      await db.exec("RESET ROLE");
    }
    for (const sql of [
      "DELETE FROM billing_v2_receipts",
      "TRUNCATE billing_v2_receipts",
      "UPDATE billing_v2_receipts SET credit_grant = 0",
    ]) {
      await expect(db.exec(sql)).rejects.toThrow(/append-only/i);
    }
    expect(await receiptCount(owner.id)).toBe(1);
  });
});
