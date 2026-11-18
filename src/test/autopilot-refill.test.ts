import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AUTOPILOT_REFILL_MS, shouldRefillNow } from "@/lib/autopilot-refill";
import { authorizeWorkerToken } from "@/lib/autopilot-refill.server";

describe("autopilot refill interval", () => {
  it("runs immediately the first time, then waits the default 20 minutes", () => {
    const now = 1_000_000;
    expect(shouldRefillNow(null, now)).toBe(true);
    expect(shouldRefillNow(undefined, now)).toBe(true);
    expect(shouldRefillNow(now, now)).toBe(false);
    expect(shouldRefillNow(now, now + AUTOPILOT_REFILL_MS - 1)).toBe(false);
    expect(shouldRefillNow(now, now + AUTOPILOT_REFILL_MS)).toBe(true);
    expect(AUTOPILOT_REFILL_MS).toBe(20 * 60 * 1000);
  });
});

describe("autopilot refill auth", () => {
  const token = "worker-secret";

  it("accepts the same bearer token as the render worker", () => {
    const ok = new Request("https://trygrowig.com/api/public/worker/autopilot-refill", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(authorizeWorkerToken(ok, token)).toBe(true);
  });

  it("rejects a missing, blank, or wrong token", () => {
    const url = "https://trygrowig.com/api/public/worker/autopilot-refill";
    expect(authorizeWorkerToken(new Request(url, { method: "POST" }), token)).toBe(false);
    expect(authorizeWorkerToken(new Request(url, { method: "POST", headers: { Authorization: "Bearer no" } }), token)).toBe(false);
    expect(authorizeWorkerToken(new Request(url, { method: "POST", headers: { Authorization: `Bearer ${token}` } }), "")).toBe(false);
    expect(authorizeWorkerToken(new Request(url, { method: "POST", headers: { Authorization: `Bearer ${token}` } }), undefined)).toBe(false);
  });
});

describe("background refill does not spend demo quota", () => {
  it("calls runGalleryAutopilot with paidOnly", () => {
    const src = readFileSync("src/lib/autopilot-refill.server.ts", "utf8");
    expect(src).toMatch(/paidOnly:\s*true/);
  });
});
