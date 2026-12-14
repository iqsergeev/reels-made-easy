import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { paidFromPaymentMethods, zernioPaidByKey } from "@/lib/zernio-paid.server";

const res = (status: number, body: unknown) =>
  ({ status, json: async () => body }) as unknown as Response;

describe("платный аккаунт Zernio - только при сохранённой карте", () => {
  it("платно только если paymentMethods не пуст", () => {
    expect(paidFromPaymentMethods({ paymentMethods: [{ id: "pm_1" }] })).toBe(true);
    expect(paidFromPaymentMethods({ paymentMethods: [] })).toBe(false);
    expect(paidFromPaymentMethods({ plan: { isPaid: true } })).toBe(false);
    expect(paidFromPaymentMethods(null)).toBe(false);
    expect(paidFromPaymentMethods({ paymentMethods: "x" })).toBe(false);
  });

  it("запрос идёт на /v1/billing/payment-methods своим ключом", async () => {
    const f = vi.fn(async () => res(200, { paymentMethods: [{ id: "pm_1" }] }));
    expect(await zernioPaidByKey("sk_test", f as unknown as typeof fetch)).toBe(true);
    expect((f.mock.calls[0] as unknown as [string])[0]).toBe(
      "https://zernio.com/api/v1/billing/payment-methods",
    );
  });

  it("ошибка, 403, 404, таймаут - бесплатно", async () => {
    for (const st of [401, 403, 404, 500]) {
      const f = vi.fn(async () => res(st, { paymentMethods: [{ id: "pm" }] }));
      expect(await zernioPaidByKey("sk_test", f as unknown as typeof fetch)).toBe(false);
    }
    const boom = vi.fn(async () => {
      throw new Error("timeout");
    });
    expect(await zernioPaidByKey("sk_test", boom as unknown as typeof fetch)).toBe(false);
  });

  it("счётчик на экране Zernio рисуется только при платном аккаунте", () => {
    const src = readFileSync("src/components/cabinet/ZernioConnectMock.tsx", "utf8");
    expect(src).toContain("{zernioPaid && (");
    expect(src).toContain('data-testid="zernio-accounts-limit"');
    const paid = readFileSync("src/lib/zernio-paid.server.ts", "utf8");
    expect(paid).not.toContain("ZERNIO_API_KEY");
    expect(paid).toContain("loadUserZernioKey");
  });
});
