import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveBrowserSupabaseUrl, sessionStorageKey } from "@/integrations/supabase/browser-url";
import { AUTH_COPY } from "@/lib/auth-copy";

const verifyOtp = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { verifyOtp: (...a: unknown[]) => verifyOtp(...a) } } }));

describe("same-origin backend URL", () => {
  const api = "https://api.example.com";
  it("uses page origin on the main domain", () => {
    expect(resolveBrowserSupabaseUrl(api, { hostname: "xreels.one", origin: "https://xreels.one" })).toBe("https://xreels.one");
    expect(resolveBrowserSupabaseUrl(api, { hostname: "www.xreels.one", origin: "https://www.xreels.one" })).toBe("https://www.xreels.one");
  });
  it("keeps public URL elsewhere", () => {
    expect(resolveBrowserSupabaseUrl(api, { hostname: "localhost", origin: "http://localhost:3000" })).toBe(api);
  });
  it("keeps session key of the public URL", () => {
    expect(sessionStorageKey(api)).toBe("sb-api-auth-token");
  });
});

describe("auth timeout", () => {
  afterEach(() => vi.useRealTimers());
  it("verifyEmailCode resolves with VPN hint after 15 s instead of hanging", async () => {
    vi.useFakeTimers();
    verifyOtp.mockReturnValue(new Promise(() => {}));
    const { verifyEmailCode } = await import("@/lib/auth");
    const p = verifyEmailCode("a@b.c", "12345678", "ru");
    await vi.advanceTimersByTimeAsync(15_000);
    await expect(p).resolves.toEqual({ ok: false, message: AUTH_COPY.ru.verifyTimeout });
  });
  it("copy uses short dash and VPN hint", () => {
    expect(AUTH_COPY.ru.vpnHint).toBe("При включённом VPN сайт и вход могут работать с перебоями - отключи его или добавь xreels.one в исключения.");
    expect(AUTH_COPY.ru.vpnHint + AUTH_COPY.ru.verifyTimeout).not.toContain("—");
  });
});
