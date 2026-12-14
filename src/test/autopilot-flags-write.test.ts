import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("запись флагов автопилота", () => {
  it("идёт с сервера (service role): у роли authenticated на profiles только SELECT", () => {
    const src = readFileSync("src/lib/autopilot-flags.functions.ts", "utf8");
    const write = src.slice(src.indexOf("export const setAutopilotFlags"));
    expect(write).toContain("supabaseAdmin");
    expect(write).toMatch(/supabaseAdmin\.from\("profiles"\)\.update\(patch as never\)\.eq\("user_id", context\.userId\)/);
    expect(write).not.toMatch(/context\.supabase\.from\("profiles"\)\.update/);
  });
});
