import { describe, expect, it } from "vitest";
import { renewedUntil } from "@/lib/renew-month";

const now = new Date("2026-12-08T08:00:00.000Z");

describe("renewedUntil: max(subscription_expires_at, now()) + 30 дней", () => {
  it("активный тариф - +30 дней к дате окончания", () => {
    expect(renewedUntil("2027-01-06T20:00:00.000Z", now)).toBe("2027-02-05T20:00:00.000Z");
  });
  it("тариф уже закончился - 30 дней от сейчас", () => {
    expect(renewedUntil("2026-12-01T08:00:00.000Z", now)).toBe("2027-01-07T08:00:00.000Z");
  });
  it("даты нет - 30 дней от сейчас", () => {
    expect(renewedUntil(null, now)).toBe("2027-01-07T08:00:00.000Z");
  });
});
