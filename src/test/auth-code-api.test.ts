import { beforeEach, describe, expect, it, vi } from "vitest";

const sb = vi.hoisted(() => ({
  signInWithOtp: vi.fn(),
  verifyOtp: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { signInWithOtp: sb.signInWithOtp, verifyOtp: sb.verifyOtp, getUser: vi.fn(), onAuthStateChange: vi.fn() } },
}));

import { EMAIL_CODE_WAIT_MS, requestEmailCode, verifyEmailCode, verifyEmailLinkHash } from "@/lib/auth";

beforeEach(() => {
  sb.signInWithOtp.mockReset();
  sb.verifyOtp.mockReset();
});

describe("requestEmailCode", () => {
  it("asks Supabase for a code, may create the user and keeps the language", async () => {
    sb.signInWithOtp.mockResolvedValue({ error: null });
    const res = await requestEmailCode(" a@b.co ", "en");
    expect(res).toEqual({ ok: true });
    expect(sb.signInWithOtp).toHaveBeenCalledWith({
      email: "a@b.co",
      options: {
        shouldCreateUser: true,
        emailRedirectTo: `${window.location.origin}/cabinet?section=chat`,
        data: { locale: "en" },
      },
    });
  });
  it("maps the send rate limit to a Russian message", async () => {
    sb.signInWithOtp.mockResolvedValue({
      error: { message: "For security purposes, you can only request this after 42 seconds." },
    });
    const res = await requestEmailCode("a@b.co", "ru");
    expect(res).toEqual({ ok: false, message: "Слишком много попыток, попробуй через минуту" });
  });
});

describe("requestEmailCode: slow or failed connection", () => {
  it("returns an error after the wait limit without retrying", async () => {
    vi.useFakeTimers();
    try {
      sb.signInWithOtp.mockReturnValue(new Promise(() => {}));
      const pending = requestEmailCode("a@b.co", "ru");
      await vi.advanceTimersByTimeAsync(EMAIL_CODE_WAIT_MS);
      await expect(pending).resolves.toMatchObject({ ok: false, message: expect.stringContaining("задерживается") });
      expect(sb.signInWithOtp).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("handles a rejected request without leaving it pending", async () => {
    sb.signInWithOtp.mockRejectedValue(new TypeError("fetch failed"));
    await expect(requestEmailCode("a@b.co", "ru")).resolves.toMatchObject({ ok: false, message: expect.stringContaining("Проверь интернет") });
    expect(sb.signInWithOtp).toHaveBeenCalledTimes(1);
  });
});

describe("verifyEmailCode", () => {
  it("verifies with type email", async () => {
    sb.verifyOtp.mockResolvedValue({ error: null });
    const res = await verifyEmailCode("a@b.co", "123456", "ru");
    expect(res).toEqual({ ok: true });
    expect(sb.verifyOtp).toHaveBeenCalledWith({ email: "a@b.co", token: "123456", type: "email" });
  });
  it("maps an expired or wrong code to one clear message", async () => {
    sb.verifyOtp.mockResolvedValue({ error: { message: "Token has expired or is invalid" } });
    const res = await verifyEmailCode("a@b.co", "000000", "ru");
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.message).toMatch(/Код не подошёл или устарел/);
  });
});

describe("canonical email link", () => {
  const hash = "ab".repeat(28);
  it("verifies only the token hash with the fixed email type", async () => {
    sb.verifyOtp.mockResolvedValue({ error: null });
    await expect(verifyEmailLinkHash(hash)).resolves.toEqual({ ok: true });
    expect(sb.verifyOtp).toHaveBeenCalledExactlyOnceWith({ token_hash: hash, type: "email" });
  });
  it("rejects malformed or mixed credentials without making a request", async () => {
    await expect(verifyEmailLinkHash(hash + "&type=recovery")).resolves.toMatchObject({ ok: false });
    expect(sb.verifyOtp).not.toHaveBeenCalled();
  });
  it("turns a network error into a message, without a retry", async () => {
    sb.verifyOtp.mockRejectedValue(new TypeError("fetch failed"));
    await expect(verifyEmailLinkHash(hash)).resolves.toMatchObject({ ok: false });
    expect(sb.verifyOtp).toHaveBeenCalledTimes(1);
  });
});
