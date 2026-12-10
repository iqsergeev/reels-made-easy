import { describe, expect, it } from "vitest";
import { validateNewEmail } from "@/lib/account-settings";

describe("validateNewEmail", () => {
  it("accepts a new valid address", () => {
    expect(validateNewEmail(" new@example.com ", "old@example.com")).toBeNull();
  });
  it("rejects typos and the current address", () => {
    expect(validateNewEmail("new@example", "old@example.com")).toMatch(/опечатка/);
    expect(validateNewEmail("Old@Example.com", "old@example.com")).toMatch(/текущая/);
  });
});
