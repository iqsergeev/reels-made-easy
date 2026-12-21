import { describe, expect, it } from "vitest";
import { hasStoredSessionHint, shouldRedirectHomeToOkiChat } from "./home-redirect";

describe("shouldRedirectHomeToOkiChat", () => {
  it("вошедший на / уходит в чат OKI", () => expect(shouldRedirectHomeToOkiChat("", "", true)).toBe(true));
  it("гость остаётся на лендинге", () => expect(shouldRedirectHomeToOkiChat("", "", false)).toBe(false));
  it("?landing=1 оставляет лендинг", () => expect(shouldRedirectHomeToOkiChat("?landing=1", "", true)).toBe(false));
  it("auth и payment параметры не перехватываются", () => {
    for (const s of ["?code=abc", "?payment=failed", "?payment=success", "?token_hash=x&type=magiclink", "?error=denied"])
      expect(shouldRedirectHomeToOkiChat(s, "", true)).toBe(false);
    expect(shouldRedirectHomeToOkiChat("", "#access_token=x", true)).toBe(false);
  });
  it("utm не мешает редиректу", () => expect(shouldRedirectHomeToOkiChat("?utm_source=tg", "", true)).toBe(true));
});

describe("hasStoredSessionHint", () => {
  const mk = (keys: string[]) => ({ length: keys.length, key: (i: number) => keys[i] ?? null });
  it("видит токен supabase", () => expect(hasStoredSessionHint(mk(["x", "sb-abc-auth-token"]))).toBe(true));
  it("без токена - нет", () => expect(hasStoredSessionHint(mk(["x"]))).toBe(false));
});
