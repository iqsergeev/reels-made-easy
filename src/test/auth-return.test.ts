import { describe, expect, it } from "vitest";
import { LINK_EXPIRED_HREF, isLinkExpired, parseAuthReturn } from "@/lib/auth-return";

describe("возврат по ссылке из письма", () => {
  it("токены в хэше - сессия", () => {
    expect(parseAuthReturn("#access_token=a&expires_in=3600&refresh_token=b&token_type=bearer&type=magiclink")).toBe(
      "session",
    );
  });

  it("ошибка в хэше - ссылка устарела", () => {
    expect(
      parseAuthReturn("#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired"),
    ).toBe("error");
  });

  it("пустой хэш и чужие якоря - ничего про вход", () => {
    expect(parseAuthReturn("")).toBeNull();
    expect(parseAuthReturn("#")).toBeNull();
    expect(parseAuthReturn("#pricing")).toBeNull();
  });

  it("ошибка важнее токена", () => {
    expect(parseAuthReturn("#error=x&access_token=y")).toBe("error");
  });

  it("экран входа знает про устаревшую ссылку", () => {
    expect(LINK_EXPIRED_HREF).toBe("/login?link=expired");
    expect(isLinkExpired("?link=expired", "")).toBe(true);
    expect(isLinkExpired("", "#error_code=otp_expired")).toBe(true);
    expect(isLinkExpired("", "")).toBe(false);
    expect(isLinkExpired("?link=other", "#access_token=a")).toBe(false);
  });
});

import { parseVerifyLink } from "@/lib/auth-verify-link";

describe("ссылка с кодом из письма", () => {
  it("код и почта из адреса, плюс в почте закодирован", () => {
    expect(parseVerifyLink("?code=12345678&email=dh1fcy9x%2Blogintest%40mail.grokbot.com")).toEqual({
      email: "dh1fcy9x+logintest@mail.grokbot.com",
      code: "12345678",
    });
  });

  it("незакодированный плюс пришёл пробелом - возвращаем плюс", () => {
    expect(parseVerifyLink("?code=123456&email=a+b@mail.com")?.email).toBe("a+b@mail.com");
  });

  it("нет ни кода, ни почты - обычное открытие страницы", () => {
    expect(parseVerifyLink("")).toBeNull();
    expect(parseVerifyLink("?utm=1")).toBeNull();
  });

  it("битый код или почта - пустые поля, форма покажет подсказку", () => {
    expect(parseVerifyLink("?code=12&email=a@b.co")).toEqual({ email: "a@b.co", code: "" });
    expect(parseVerifyLink("?code=12345678&email=oops")).toEqual({ email: "", code: "12345678" });
    expect(parseVerifyLink("?code=abcdefgh&email=a@b.co")?.code).toBe("");
  });
});
