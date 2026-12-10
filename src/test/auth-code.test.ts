import { describe, expect, it } from "vitest";
import {
  CODE_RESEND_SECONDS,
  EMAIL_CODE_MAX_LENGTH,
  EMAIL_CODE_MIN_LENGTH,
  cleanCode,
  isCompleteCode,
  resendSecondsLeft,
} from "@/lib/auth-code";

describe("email code helpers", () => {
  it("keeps only digits, up to the code length", () => {
    expect(EMAIL_CODE_MIN_LENGTH).toBe(6);
    expect(EMAIL_CODE_MAX_LENGTH).toBe(8);
    expect(cleanCode("12 34-56")).toBe("123456");
    expect(cleanCode("1234 5678")).toBe("12345678");
    expect(cleanCode("abc")).toBe("");
    expect(cleanCode("1234567890")).toBe("12345678");
  });
  it("accepts a code of 6 to 8 digits (the length is a backend setting)", () => {
    expect(isCompleteCode("123456")).toBe(true);
    expect(isCompleteCode("12345678")).toBe(true);
    expect(isCompleteCode("12345")).toBe(false);
    expect(isCompleteCode("123456789")).toBe(false);
    expect(isCompleteCode("12345a")).toBe(false);
  });
  it("counts down the resend pause from 60 seconds", () => {
    expect(CODE_RESEND_SECONDS).toBe(60);
    expect(resendSecondsLeft(1_000, 1_000)).toBe(60);
    expect(resendSecondsLeft(1_000, 31_000)).toBe(30);
    expect(resendSecondsLeft(1_000, 61_000)).toBe(0);
    expect(resendSecondsLeft(1_000, 500_000)).toBe(0);
  });
});
