import { describe, expect, it, vi } from "vitest";
import {
  invoiceReturnUrls,
  manualPlanAvailability,
  names,
  paymentReturnOrigin,
  startManualPlanCheckout,
} from "@/lib/manual-plans.server";

const productId = crypto.randomUUID(),
  basic = crypto.randomUUID(),
  full = crypto.randomUUID();
const env = {
  LAVA_API_KEY: "test-key",
  LAVA_MANUAL_PRODUCT_ID: productId,
  LAVA_BACKINGS_OFFER_ID: basic,
  LAVA_FULL_OFFER_ID: full,
  LAVA_MANUAL_SALES: "1",
  YAPING_ENABLED: "1",
};
const offer = (offerId: string, offerName: string, amount: number) => ({
  productId,
  offerId,
  offerName,
  productTitle: "xReels",
  productType: "SUBSCRIPTION",
  recurrent: null,
  prices: [{ amount, currency: "RUB", periodicity: "MONTHLY" }],
});
const items = [offer(basic, names.backings, 1690), offer(full, names.full, 4990)];

describe("manual plan catalog", () => {
  it("only displays checked monthly subscriptions", () => {
    expect(manualPlanAvailability(items, env)).toEqual({ backings: true, full: true });
    expect(manualPlanAvailability([offer(basic, names.backings, 1590)], env)?.backings).toBe(false);
    expect(manualPlanAvailability(items, { ...env, LAVA_MANUAL_SALES: "0" })).toBeNull();
    expect(manualPlanAvailability(items, { ...env, LAVA_FULL_OFFER_ID: basic })).toBeNull();
    expect(
      manualPlanAvailability(items, { ...env, LAVA_FULL_OFFER_ID: basic, LAVA_BACKINGS_OFFER_ID: full }),
    ).toEqual({ backings: false, full: false });
  });
});

describe("payment return origin", () => {
  it("sends success, failure and cancel back to xreels.one", () => {
    expect(paymentReturnOrigin("https://xreels.fun/cabinet")).toBe("https://xreels.one");
    expect(paymentReturnOrigin("https://www.xreels.fun")).toBe("https://xreels.one");
    expect(paymentReturnOrigin("https://xreels.one")).toBe("https://xreels.one");
    const urls = invoiceReturnUrls("https://xreels.fun");
    expect(urls).toEqual({
      successful_return_url: "https://xreels.one/cabinet?section=billing&payment=success",
      failure_return_url: "https://xreels.one/cabinet?section=billing&payment=failed",
      cancel_return_url: "https://xreels.one/cabinet?section=billing",
    });
    expect(JSON.stringify(urls)).not.toContain("xreels.fun");
    expect(invoiceReturnUrls("https://xreels.one", "chat")).toEqual({
      successful_return_url: "https://xreels.one/cabinet?payment=success",
      failure_return_url: "https://xreels.one/cabinet?payment=failed",
      cancel_return_url: "https://xreels.one/cabinet",
    });
  });
});

describe("manual plan invoice checkout", () => {
  it.each([
    ["backings", basic, 1690],
    ["full", full, 4990],
  ] as const)("creates a monthly RUB invoice for %s", async (plan, offerId, _amount) => {
    const createInvoice = vi.fn().mockResolvedValue({
      ok: true,
      paymentUrl: "https://pay.example.test/invoice",
      id: "inv-1",
      attempt: 1,
    });
    const result = await startManualPlanCheckout(
      {
        plan,
        origin: "https://xreels.fun",
        email: "buyer@example.test",
        expiresAt: null,
      },
      {
        env,
        loadOffers: async () => items,
        createInvoice,
      },
    );
    expect(result).toEqual({ ok: true, paymentUrl: "https://pay.example.test/invoice" });
    expect(createInvoice).toHaveBeenCalledOnce();
    expect(createInvoice.mock.calls[0]![0]).toBe("test-key");
    expect(createInvoice.mock.calls[0]![1]).toMatchObject({
      email: "buyer@example.test",
      offerId,
      currency: "RUB",
      periodicity: "MONTHLY",
      successful_return_url: "https://xreels.one/cabinet?section=billing&payment=success",
      failure_return_url: "https://xreels.one/cabinet?section=billing&payment=failed",
      cancel_return_url: "https://xreels.one/cabinet?section=billing",
    });
    expect(JSON.stringify(createInvoice.mock.calls[0]![1])).not.toContain("xreels.fun");
    expect(JSON.stringify(createInvoice.mock.calls[0]![1])).not.toContain("app.lava.top/products");
  });

  it("returns a clean error when invoice creation fails", async () => {
    const createInvoice = vi.fn().mockResolvedValue({
      ok: false,
      error: "Не удалось создать оплату, попробуй ещё раз",
      reason: "lava 500",
    });
    await expect(
      startManualPlanCheckout(
        { plan: "backings", origin: "https://xreels.one", email: "buyer@example.test", expiresAt: null },
        { env, loadOffers: async () => items, createInvoice },
      ),
    ).resolves.toEqual({ ok: false, error: "Не удалось создать оплату, попробуй ещё раз" });
  });

  it("does not create an invoice without the signed-in email", async () => {
    const createInvoice = vi.fn();
    await expect(
      startManualPlanCheckout(
        { plan: "full", origin: "https://xreels.one", email: null, expiresAt: null },
        { env, loadOffers: async () => items, createInvoice },
      ),
    ).resolves.toMatchObject({ ok: false });
    expect(createInvoice).not.toHaveBeenCalled();
  });

  it("does not invoice a plan that failed the catalog check", async () => {
    const createInvoice = vi.fn();
    await expect(
      startManualPlanCheckout(
        { plan: "full", origin: "https://xreels.one", email: "buyer@example.test", expiresAt: null },
        {
          env,
          loadOffers: async () => [offer(basic, names.backings, 1690)],
          createInvoice,
        },
      ),
    ).resolves.toMatchObject({ ok: false });
    expect(createInvoice).not.toHaveBeenCalled();
  });
});

describe("optional one-time offers (no auto-renew)", () => {
  const oneTimeBasic = crypto.randomUUID();
  const oneTimeOffer = {
    productId: crypto.randomUUID(),
    offerId: oneTimeBasic,
    offerName: "xReels - Базовый (30 дней)",
    productTitle: "xReels",
    productType: "DIGITAL_PRODUCT",
    recurrent: null,
    prices: [{ amount: 1690, currency: "RUB", periodicity: "ONE_TIME" }],
  };

  it("exposes oneTime availability only when ONE_TIME offer env is configured and verified", () => {
    expect(
      manualPlanAvailability([...items, oneTimeOffer], {
        ...env,
        LAVA_OFFER_BACKINGS_ONETIME: oneTimeBasic,
      }),
    ).toEqual({
      backings: true,
      full: true,
      oneTime: { backings: true, full: false },
    });
  });

  it("creates a ONE_TIME invoice when autoRenew is false and one-time offer exists", async () => {
    const createInvoice = vi.fn().mockResolvedValue({
      ok: true,
      paymentUrl: "https://pay.example.test/onetime",
      id: "inv-ot-1",
      attempt: 1,
    });
    const result = await startManualPlanCheckout(
      {
        plan: "backings",
        origin: "https://xreels.one",
        email: "buyer@example.test",
        expiresAt: null,
        autoRenew: false,
      },
      {
        env: { ...env, LAVA_OFFER_BACKINGS_ONETIME: oneTimeBasic },
        loadOffers: async () => [oneTimeOffer],
        createInvoice,
      },
    );
    expect(result).toEqual({ ok: true, paymentUrl: "https://pay.example.test/onetime" });
    expect(createInvoice.mock.calls[0]![1]).toMatchObject({
      offerId: oneTimeBasic,
      currency: "RUB",
      periodicity: "ONE_TIME",
    });
  });

  it("refuses autoRenew: false if no ONE_TIME offer is configured (never silently falls back to MONTHLY)", async () => {
    const createInvoice = vi.fn();
    const result = await startManualPlanCheckout(
      {
        plan: "backings",
        origin: "https://xreels.one",
        email: "buyer@example.test",
        expiresAt: null,
        autoRenew: false,
      },
      {
        env,
        loadOffers: async () => items,
        createInvoice,
      },
    );
    expect(result.ok).toBe(false);
    expect(createInvoice).not.toHaveBeenCalled();
  });
});
