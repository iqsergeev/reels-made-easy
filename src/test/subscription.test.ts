import { describe, expect, it } from "vitest";
import { hasActiveSubscription, isSubscriptionAutoRenewCancelled } from "@/lib/subscription";

describe("subscription access", () => {
  const now = Date.parse("2026-11-11T12:00:00Z");

  it("opens access for an active unexpired subscription", () => {
    expect(hasActiveSubscription({ subscription_status: "active", subscription_expires_at: "2026-12-11T12:00:00Z" }, now)).toBe(true);
    expect(isSubscriptionAutoRenewCancelled({ subscription_status: "active", subscription_expires_at: "2026-12-11T12:00:00Z" }, now)).toBe(false);
  });

  it("keeps paid access until subscription_expires_at when auto-renew is cancelled", () => {
    const profile = { subscription_status: "cancelled", subscription_expires_at: "2026-12-11T12:00:00Z" };
    expect(hasActiveSubscription(profile, now)).toBe(true);
    expect(isSubscriptionAutoRenewCancelled(profile, now)).toBe(true);
  });

  it("revokes access at or after the expiration date for both active and cancelled", () => {
    expect(hasActiveSubscription({ subscription_status: "active", subscription_expires_at: "2026-11-11T12:00:00Z" }, now)).toBe(false);
    expect(hasActiveSubscription({ subscription_status: "cancelled", subscription_expires_at: "2026-11-11T12:00:00Z" }, now)).toBe(false);
    expect(isSubscriptionAutoRenewCancelled({ subscription_status: "cancelled", subscription_expires_at: "2026-11-11T12:00:00Z" }, now)).toBe(false);
  });

  it("does not grant access for demo, missing expiration, or null profile", () => {
    expect(hasActiveSubscription({ subscription_status: "demo", subscription_expires_at: "2026-12-11T12:00:00Z" }, now)).toBe(false);
    expect(hasActiveSubscription({ subscription_status: "active", subscription_expires_at: null }, now)).toBe(false);
    expect(hasActiveSubscription({ subscription_status: "cancelled", subscription_expires_at: null }, now)).toBe(false);
    expect(hasActiveSubscription(null, now)).toBe(false);
  });
});
