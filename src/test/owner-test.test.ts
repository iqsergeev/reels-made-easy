import { describe, expect, it } from "vitest";
import {
  OWNER_TEST_EMAILS,
  TEST_SUBSCRIPTION_DAYS,
  isOwnerTestUser,
  processingBatchIds,
  testSubscriptionExpiresAt,
} from "@/lib/owner-test";

const confirmed = "2026-11-01T10:00:00Z";

describe("owner test tools: owner check", () => {
  it("allows only the owner email", () => {
    expect(OWNER_TEST_EMAILS).toEqual(["iqsergeev@gmail.com"]);
    expect(isOwnerTestUser({ email: "iqsergeev@gmail.com", email_confirmed_at: confirmed })).toBe(
      true,
    );
  });
  it("ignores case and surrounding spaces", () => {
    expect(isOwnerTestUser({ email: " IQSergeev@Gmail.COM ", email_confirmed_at: confirmed })).toBe(
      true,
    );
  });
  it("requires a confirmed email", () => {
    expect(isOwnerTestUser({ email: "iqsergeev@gmail.com", email_confirmed_at: null })).toBe(false);
    expect(isOwnerTestUser({ email: "iqsergeev@gmail.com" })).toBe(false);
  });
  it("rejects other and look-alike addresses", () => {
    for (const email of [
      "someone@gmail.com",
      "iqsergeev@gmail.com.evil.io",
      "xiqsergeev@gmail.com",
      "iqsergeev@googlemail.com",
      "iqsergeev+test@gmail.com",
      "",
    ]) {
      expect(isOwnerTestUser({ email, email_confirmed_at: confirmed })).toBe(false);
    }
  });
  it("rejects missing users", () => {
    expect(isOwnerTestUser(null)).toBe(false);
    expect(isOwnerTestUser(undefined)).toBe(false);
    expect(isOwnerTestUser({ email: null, email_confirmed_at: confirmed })).toBe(false);
  });
});

describe("owner test tools: helpers", () => {
  it("sets the test subscription for 30 days", () => {
    const now = Date.parse("2026-11-14T00:00:00Z");
    expect(TEST_SUBSCRIPTION_DAYS).toBe(30);
    expect(testSubscriptionExpiresAt(now)).toBe("2026-12-14T00:00:00.000Z");
  });
  it("finds batches the worker is rendering", () => {
    expect(
      processingBatchIds([
        { id: "a", status: "ready" },
        { id: "b", status: "processing" },
        { id: "c", status: "queued" },
      ]),
    ).toEqual(["b"]);
  });
});
