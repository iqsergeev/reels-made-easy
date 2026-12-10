import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");

describe("password sign-in is gone from the product UI", () => {
  it("old password screens redirect to /login", () => {
    for (const route of ["src/routes/forgot-password.tsx", "src/routes/reset-password.tsx"]) {
      const src = read(route);
      expect(src).toContain("redirect");
      expect(src).toContain('to: "/login"');
    }
  });
  it("password components are deleted", () => {
    for (const f of [
      "src/components/auth/ForgotPasswordForm.tsx",
      "src/components/auth/ResetPasswordForm.tsx",
      "src/components/ui/password-input.tsx",
    ]) {
      expect(existsSync(f)).toBe(false);
    }
  });
  it("the auth module has no password calls", () => {
    const src = read("src/lib/auth.ts");
    expect(src).not.toMatch(/signInWithPassword|signUp\(|resetPasswordForEmail|password:/);
  });
});
