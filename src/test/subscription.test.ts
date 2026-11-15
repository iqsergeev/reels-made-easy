import { describe, expect, it } from "vitest";
import { hasActiveAutopost, hasActiveSubscription } from "@/lib/subscription";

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

describe("autopost add-on", () => {
  const now = Date.parse("2026-11-11T12:00:00Z");
  it("opens publishing only for an active unexpired add-on", () => {
    expect(hasActiveAutopost({ autopost_status: "active", autopost_expires_at: "2026-12-11T12:00:00Z" }, now)).toBe(true);
  });
  it("does not follow the main subscription fields", () => {
    expect(hasActiveAutopost({ autopost_status: "none", autopost_expires_at: "2026-12-11T12:00:00Z" }, now)).toBe(false);
    expect(hasActiveAutopost({ autopost_status: "cancelled", autopost_expires_at: "2026-12-11T12:00:00Z" }, now)).toBe(false);
  });
  it("revokes access at the expiration date and without a profile", () => {
    expect(hasActiveAutopost({ autopost_status: "active", autopost_expires_at: "2026-11-11T12:00:00Z" }, now)).toBe(false);
    expect(hasActiveAutopost({ autopost_status: "active", autopost_expires_at: null }, now)).toBe(false);
    expect(hasActiveAutopost(null, now)).toBe(false);
  });
});
