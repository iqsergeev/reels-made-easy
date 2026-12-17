import { describe, expect, it } from "vitest";
import { requireBrowserSupabaseConfig } from "../../ops/web-dry-run/browser-supabase";

const url = "https://preview.example.invalid/supabase";
const opaque = "sb_publishable_synthetic_browser_test_only";
function jwt(role: string) {
  return [
    Buffer.from('{"alg":"HS256"}').toString("base64url"),
    Buffer.from(JSON.stringify({ role })).toString("base64url"),
    "synthetic-signature",
  ].join(".");
}

describe("release browser env guard", () => {
  it("accepts an HTTPS public endpoint and both types of public credential", () => {
    for (const value of [opaque, jwt("anon")]) {
      expect(() =>
        requireBrowserSupabaseConfig({
          VITE_SUPABASE_URL: url,
          VITE_SUPABASE_PUBLISHABLE_KEY: value,
        }),
      ).not.toThrow();
    }
  });

  it("fails when only runtime settings exist, even with public runtime credentials", () => {
    expect(() =>
      requireBrowserSupabaseConfig({ SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: opaque }),
    ).toThrow("VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY");
  });

  it.each([
    "",
    "http://preview.example.invalid",
    "https://person:placeholder@preview.example.invalid",
    "https://preview.example.invalid?separate=setting",
    "https://preview.example.invalid#fragment",
    "https://preview.example.invalid\\unsafe",
  ])("fails for an invalid URL (%s)", (invalid) => {
    expect(() =>
      requireBrowserSupabaseConfig({
        VITE_SUPABASE_URL: invalid,
        VITE_SUPABASE_PUBLISHABLE_KEY: opaque,
      }),
    ).toThrow(/VITE_SUPABASE_URL$/);
  });

  it.each([
    "",
    "sb_secret_synthetic_must_not_leak",
    "malformed.known.invalid",
    jwt("service_role"),
    jwt("authenticated"),
  ])("fails for nonpublic or invalid credentials without echoing the value", (invalid) => {
    let message = "";
    try {
      requireBrowserSupabaseConfig({
        VITE_SUPABASE_URL: url,
        VITE_SUPABASE_PUBLISHABLE_KEY: invalid,
      });
    } catch (error) {
      message = String(error);
    }
    expect(message).toMatch(/VITE_SUPABASE_PUBLISHABLE_KEY$/);
    if (invalid) expect(message).not.toContain(invalid);
  });
});
