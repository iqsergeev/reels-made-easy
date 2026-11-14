import { describe, expect, it } from "vitest";
import {
  DEMO_BATCHES,
  canCreateBatch,
  countsTowardDemo,
  isDemoLimitError,
  needsPayment,
} from "@/lib/demo-limit";

describe("demo batch limit", () => {
  it("lets a new demo account create its first batch", () => {
    expect(canCreateBatch({ active: false, usedBatches: 0 })).toBe(true);
    expect(needsPayment({ active: false, usedBatches: 0 })).toBe(false);
  });

  it("requires payment after the free demo batch", () => {
    expect(DEMO_BATCHES).toBe(1);
    expect(canCreateBatch({ active: false, usedBatches: 1 })).toBe(false);
    expect(needsPayment({ active: false, usedBatches: 1 })).toBe(true);
    expect(needsPayment({ active: false, usedBatches: 5 })).toBe(true);
  });

  it("never limits an active subscription", () => {
    expect(canCreateBatch({ active: true, usedBatches: 0 })).toBe(true);
    expect(canCreateBatch({ active: true, usedBatches: 40 })).toBe(true);
    expect(needsPayment({ active: true, usedBatches: 40 })).toBe(false);
  });

  it("does not count failed batches toward the demo", () => {
    expect(countsTowardDemo("queued")).toBe(true);
    expect(countsTowardDemo("processing")).toBe(true);
    expect(countsTowardDemo("ready")).toBe(true);
    expect(countsTowardDemo("failed")).toBe(false);
  });

  it("recognises the database trigger error", () => {
    expect(isDemoLimitError({ message: "demo_limit_reached" })).toBe(true);
    expect(isDemoLimitError({ message: "duplicate key value" })).toBe(false);
    expect(isDemoLimitError(null)).toBe(false);
  });
});
