import { describe, expect, it, vi } from "vitest";
import { createLavaInvoiceRequest, lavaInvoiceAttempts } from "@/lib/lava-invoice.server";

const body = { email: "a+b@x.ru", offerId: "o", currency: "RUB", periodicity: "MONTHLY", fullName: "a+b", buyerLanguage: "RU" };
const reply = (status: number, json: unknown) => new Response(JSON.stringify(json), { status });

describe("lava invoice request", () => {
  it("drops optional fields step by step", () => {
    const a = lavaInvoiceAttempts({ ...body, paymentProvider: "UNLIMINT", paymentMethod: "CARD" });
    expect(a).toHaveLength(3);
    expect(a[1]).not.toHaveProperty("fullName");
    expect(a[2]).not.toHaveProperty("paymentProvider");
    expect(lavaInvoiceAttempts(body)).toHaveLength(2);
  });
  it("retries on 5xx and returns the first payment link", async () => {
    const f = vi.fn()
      .mockResolvedValueOnce(reply(500, { error_code: "K0000", errors: ["Something went wrong"] }))
      .mockResolvedValueOnce(reply(201, { id: "c1", paymentUrl: "https://pay" }));
    const r = await createLavaInvoiceRequest("k", body, f as unknown as typeof fetch, () => {});
    expect(r).toMatchObject({ ok: true, paymentUrl: "https://pay", attempt: 2 });
    expect(JSON.parse(f.mock.calls[1]![1].body)).not.toHaveProperty("fullName");
  });
  it("does not retry a 4xx refusal", async () => {
    const f = vi.fn().mockResolvedValue(reply(400, { error: "An invoice cannot be created for this product" }));
    const r = await createLavaInvoiceRequest("k", body, f as unknown as typeof fetch, () => {});
    expect(f).toHaveBeenCalledTimes(1);
    expect(r.ok).toBe(false);
  });
});
