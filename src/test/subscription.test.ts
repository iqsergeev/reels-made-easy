import { describe, expect, it } from "vitest";
import { hasActiveSubscription } from "@/lib/subscription";

describe("subscription access", () => {
  const now = Date.parse("2026-11-11T12:00:00Z");
  it("opens access only for an active unexpired subscription", () => {
    expect(hasActiveSubscription({ subscription_status: "active", subscription_expires_at: "2026-12-11T12:00:00Z" }, now)).toBe(true);
  });
  it("revokes access immediately on cancellation", () => {
    expect(hasActiveSubscription({ subscription_status: "cancelled", subscription_expires_at: "2026-12-11T12:00:00Z" }, now)).toBe(false);
  });
  it("revokes access at the expiration date", () => {
    expect(hasActiveSubscription({ subscription_status: "active", subscription_expires_at: "2026-11-11T12:00:00Z" }, now)).toBe(false);
  });
  it("does not grant access without an expiration or profile", () => {
    expect(hasActiveSubscription({ subscription_status: "active", subscription_expires_at: null }, now)).toBe(false);
    expect(hasActiveSubscription(null, now)).toBe(false);
  });
});
