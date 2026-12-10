import { beforeEach, describe, expect, it, vi } from "vitest";

const sb = vi.hoisted(() => ({
  signInWithOtp: vi.fn(),
  verifyOtp: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { signInWithOtp: sb.signInWithOtp, verifyOtp: sb.verifyOtp, getUser: vi.fn(), onAuthStateChange: vi.fn() } },
}));

import { requestEmailCode, verifyEmailCode } from "@/lib/auth";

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
        emailRedirectTo: `${window.location.origin}/cabinet`,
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
