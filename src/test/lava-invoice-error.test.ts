import { describe, expect, it } from "vitest";
import { lavaInvoiceFailure, lavaReason } from "@/lib/lava-invoice-error";

describe("lava invoice failure", () => {
  it("keeps status and lava message, drops links", () => {
    expect(lavaReason(400, { error: "Bad offer https://x.y/z", details: {} })).toBe("lava 400: Bad offer <url>");
    expect(lavaReason("network", null)).toBe("lava network");
  });
  it("asks for another email when lava rejects the email", () => {
    expect(lavaInvoiceFailure(400, { error: "Invalid email" }).error).toMatch(/другую почту/);
  });
  it("says payment is unavailable on auth or missing offer", () => {
    expect(lavaInvoiceFailure(404, { error: "Product with offer id not found" }).error).toMatch(/временно недоступна/);
    expect(lavaInvoiceFailure(401, "").error).toMatch(/временно недоступна/);
  });
  it("falls back to the generic retry text", () => {
    expect(lavaInvoiceFailure(500, null).error).toBe("Не удалось создать оплату, попробуй ещё раз");
  });
});
