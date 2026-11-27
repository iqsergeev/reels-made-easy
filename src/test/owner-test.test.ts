import { describe, expect, it } from "vitest";
import {
  OWNER_TEST_EMAILS,
  TEST_SUBSCRIPTION_DAYS,
  clearUserChatClientState,
  isOwnerTestUser,
  nextChatEpoch,
  ownerOnboardingResetPatch,
  processingBatchIds,
  testSubscriptionExpiresAt,
} from "@/lib/owner-test";
import { chatJobsKey, writeChatJobs } from "@/lib/chat-jobs";
import { funnelStorageKey, writeFunnel, FUNNEL_START } from "@/lib/new-user-funnel";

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

describe("owner test tools: chat reset", () => {
  it("clears onboarding state, help turns, upsell flags and bumps the epoch", () => {
    expect(nextChatEpoch(undefined)).toBe(1);
    expect(nextChatEpoch(0)).toBe(1);
    expect(nextChatEpoch(4)).toBe(5);
    const patch = ownerOnboardingResetPatch(5);
    expect(patch).toEqual({
      state: {},
      help_turns: [],
      completed_at: null,
      ai_calls: 0,
      ai_calls_day: null,
      headlines_used: 0,
      chat_epoch: 5,
    });
    expect("subscription_status" in patch).toBe(false);
  });

  it("clears only this user's chat cards and funnel from the browser", () => {
    const mem = (): Storage => {
      const m = new Map<string, string>();
      return {
        get length() { return m.size; },
        clear: () => m.clear(),
        getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
        setItem: (k: string, v: string) => { m.set(k, v); },
        removeItem: (k: string) => { m.delete(k); },
        key: (i: number) => [...m.keys()][i] ?? null,
      };
    };
    const local = mem();
    const session = mem();
    const userId = "user-1";
    const other = "user-2";
    writeChatJobs(local, userId, [
      { key: "1-a", hook: "Хук", caption: "подпись", stage: "queued", batchId: "b1" },
    ]);
    writeChatJobs(local, other, [
      { key: "1-b", hook: "Чужой", caption: "", stage: "queued", batchId: "b2" },
    ]);
    writeFunnel(local, userId, FUNNEL_START);
    session.setItem(chatJobsKey(userId), "stale");
    clearUserChatClientState(userId, [local, session]);
    expect(local.getItem(chatJobsKey(userId))).toBeNull();
    expect(local.getItem(funnelStorageKey(userId))).toBeNull();
    expect(session.getItem(chatJobsKey(userId))).toBeNull();
    expect(local.getItem(chatJobsKey(other))).not.toBeNull();
  });
});
