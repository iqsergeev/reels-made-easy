import { describe, expect, it } from "vitest";
import { hasEmailIdentity, validateNewEmail, validatePasswordChange } from "@/lib/account-settings";

describe("validateNewEmail", () => {
  it("accepts a new valid address", () => {
    expect(validateNewEmail(" new@example.com ", "old@example.com")).toBeNull();
  });
  it("rejects typos and the current address", () => {
    expect(validateNewEmail("new@example", "old@example.com")).toMatch(/опечатка/);
    expect(validateNewEmail("Old@Example.com", "old@example.com")).toMatch(/текущая/);
  });
});

describe("validatePasswordChange", () => {
  const ok = { current: "old-secret-1", next: "new-secret-1", confirm: "new-secret-1" };
  it("passes a valid change", () => {
    expect(validatePasswordChange(ok, true)).toEqual({});
  });
  it("requires the current password only when the account has one", () => {
    expect(validatePasswordChange({ ...ok, current: "" }, true).current).toBeDefined();
    expect(validatePasswordChange({ ...ok, current: "" }, false)).toEqual({});
  });
  it("checks length, match and difference", () => {
    expect(validatePasswordChange({ ...ok, next: "short", confirm: "short" }, true).next).toMatch(
      /8/,
    );
    expect(validatePasswordChange({ ...ok, confirm: "other-secret" }, true).confirm).toMatch(
      /не совпадают/,
    );
    expect(
      validatePasswordChange(
        { current: "same-secret", next: "same-secret", confirm: "same-secret" },
        true,
      ).next,
    ).toMatch(/совпадает/);
  });
});

describe("hasEmailIdentity", () => {
  it("detects email/password accounts", () => {
    expect(hasEmailIdentity([{ provider: "email" }])).toBe(true);
    expect(hasEmailIdentity([{ provider: "google" }, { provider: "email" }])).toBe(true);
  });
  it("treats OAuth-only accounts as passwordless", () => {
    expect(hasEmailIdentity([{ provider: "google" }])).toBe(false);
    expect(hasEmailIdentity([], "google")).toBe(false);
    expect(hasEmailIdentity(undefined, "email")).toBe(true);
  });
});
