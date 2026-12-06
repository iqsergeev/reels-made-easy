import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { batchStatusesChanged } from "@/lib/batch-status-diff";
import {
  CLIENT_SYNC_MIN_MS,
  SERVER_SYNC_MIN_MS,
  claimPublicationSync,
  shouldSyncPublications,
} from "@/lib/publication-sync-throttle";
import { fixedLangForPath } from "@/lib/guides-lang";
import { loadProfileParts } from "@/lib/cabinet.functions";

describe("batchStatusesChanged", () => {
  it("is false for the same statuses and true for any difference", () => {
    expect(batchStatusesChanged({ a: "queued" }, { a: "queued" })).toBe(false);
    expect(batchStatusesChanged({ a: "queued" }, { a: "processing" })).toBe(true);
    expect(batchStatusesChanged({ a: "queued" }, { a: "queued", b: "queued" })).toBe(true);
    expect(batchStatusesChanged({ a: "queued", b: "ready" }, { a: "queued" })).toBe(true);
    expect(batchStatusesChanged({}, {})).toBe(false);
  });
});

describe("publication sync throttle", () => {
  it("lets the server sync once per pause per user", () => {
    const last = new Map<string, number>();
    expect(claimPublicationSync(last, "u1", 1000)).toBe(true);
    expect(claimPublicationSync(last, "u1", 1000 + SERVER_SYNC_MIN_MS - 1)).toBe(false);
    expect(claimPublicationSync(last, "u2", 1500)).toBe(true);
    expect(claimPublicationSync(last, "u1", 1000 + SERVER_SYNC_MIN_MS)).toBe(true);
  });

  it("lets the browser sync on first visit and after the pause", () => {
    expect(shouldSyncPublications(null, 5000)).toBe(true);
    expect(shouldSyncPublications(5000, 5000 + CLIENT_SYNC_MIN_MS - 1)).toBe(false);
    expect(shouldSyncPublications(5000, 5000 + CLIENT_SYNC_MIN_MS)).toBe(true);
    expect(shouldSyncPublications(9000, 5000)).toBe(true);
  });
});

describe("guides language helper", () => {
  it("keeps the same answers as before the move", () => {
    expect(fixedLangForPath("/en/guides/x")).toBe("en");
    expect(fixedLangForPath("/en/faq")).toBe("en");
    expect(fixedLangForPath("/faq")).toBe("ru");
    expect(fixedLangForPath("/guides")).toBe("ru");
    expect(fixedLangForPath("/cabinet")).toBeNull();
  });

  it("is not pulled from the guide texts module by the root route", () => {
    const root = readFileSync(resolve(__dirname, "../routes/__root.tsx"), "utf8");
    expect(root).not.toMatch(/from ["'][^"']*guides-(content|meta)["']/);
    const lang = readFileSync(resolve(__dirname, "../lib/guides-lang.ts"), "utf8");
    expect(lang).not.toMatch(/from ["'][^"']*guides-(content|meta)["']/);
  });
});

type Result = { data: unknown; error: { code?: string; message?: string } | null };

function fakeDb(handler: (cols: string) => Result) {
  const calls: string[] = [];
  const db = {
    from: () => ({
      select: (cols: string) => {
        calls.push(cols);
        const result = handler(cols);
        const chain = { eq: () => chain, maybeSingle: () => Promise.resolve(result) };
        return chain;
      },
    }),
  };
  return { db: db as never, calls };
}

describe("loadProfileParts", () => {
  it("reads the profile with one query when all columns exist", async () => {
    const row = { niche: "fitness", subscription_status: "demo", posting_slots: ["09:00"] };
    const { db, calls } = fakeDb(() => ({ data: row, error: null }));
    const parts = await loadProfileParts(db, "u1");
    expect(calls).toHaveLength(1);
    expect(parts.core.data).toBe(row);
    expect(parts.slots.error).toBeNull();
    expect(parts.autopilot.data).toBe(row);
  });

  it("falls back to per-group reads, so a missing column only breaks its own group", async () => {
    const missing = { code: "42703", message: "column profiles.auto_approve does not exist" };
    const { db, calls } = fakeDb((cols) => {
      if (cols.includes("auto_approve") && cols.includes("niche")) return { data: null, error: missing };
      if (cols === "auto_approve") return { data: null, error: missing };
      return { data: { x: cols }, error: null };
    });
    const parts = await loadProfileParts(db, "u1");
    expect(calls.length).toBe(1 + 10);
    expect(parts.approve.error).toEqual(missing);
    expect(parts.core.error).toBeNull();
    expect(parts.core.data).toEqual({ x: "niche, niche_subtype, subscription_status, subscription_expires_at" });
  });
});
