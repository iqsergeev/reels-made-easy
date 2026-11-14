import { describe, expect, it } from "vitest";
import {
  DEMO_VIDEOS,
  canAcceptDemoAssets,
  canCreateBatch,
  countsTowardDemo,
  demoAssetsOverflowMessage,
  isDemoLimitError,
  needsPayment,
  parseDemoOverflowMessage,
  remainingDemoVideos,
  usedVideosFromBatches,
} from "@/lib/demo-limit";

describe("demo video limit", () => {
  it("lets a new demo account start with one clip", () => {
    expect(DEMO_VIDEOS).toBe(3);
    expect(canCreateBatch({ active: false, usedVideos: 0 })).toBe(true);
    expect(needsPayment({ active: false, usedVideos: 0 })).toBe(false);
    expect(canAcceptDemoAssets({ usedVideos: 0, incoming: 1 })).toBe(true);
    expect(canAcceptDemoAssets({ usedVideos: 0, incoming: 3 })).toBe(true);
  });

  it("allows another demo batch while clips remain", () => {
    expect(remainingDemoVideos(1)).toBe(2);
    expect(canCreateBatch({ active: false, usedVideos: 1 })).toBe(true);
    expect(needsPayment({ active: false, usedVideos: 1 })).toBe(false);
    expect(canAcceptDemoAssets({ usedVideos: 1, incoming: 2 })).toBe(true);
    expect(canAcceptDemoAssets({ usedVideos: 1, incoming: 3 })).toBe(false);
    expect(canAcceptDemoAssets({ usedVideos: 2, incoming: 1 })).toBe(true);
    expect(canAcceptDemoAssets({ usedVideos: 2, incoming: 2 })).toBe(false);
  });

  it("requires payment after the three-clip allowance", () => {
    expect(remainingDemoVideos(3)).toBe(0);
    expect(canCreateBatch({ active: false, usedVideos: 3 })).toBe(false);
    expect(needsPayment({ active: false, usedVideos: 3 })).toBe(true);
    expect(needsPayment({ active: false, usedVideos: 5 })).toBe(true);
    expect(canAcceptDemoAssets({ usedVideos: 3, incoming: 1 })).toBe(false);
  });

  it("never limits an active subscription", () => {
    expect(canCreateBatch({ active: true, usedVideos: 0 })).toBe(true);
    expect(canCreateBatch({ active: true, usedVideos: 40 })).toBe(true);
    expect(needsPayment({ active: true, usedVideos: 40 })).toBe(false);
  });

  it("does not count failed batches toward the demo", () => {
    expect(countsTowardDemo("queued")).toBe(true);
    expect(countsTowardDemo("processing")).toBe(true);
    expect(countsTowardDemo("ready")).toBe(true);
    expect(countsTowardDemo("failed")).toBe(false);
    expect(
      usedVideosFromBatches([
        { source_count: 1, status: "ready" },
        { source_count: 2, status: "failed" },
        { sourceCount: 1, status: "queued" },
      ]),
    ).toBe(2);
  });

  it("recognises the database trigger error and overflow copy", () => {
    expect(isDemoLimitError({ message: "demo_limit_reached" })).toBe(true);
    expect(isDemoLimitError({ message: "duplicate key value" })).toBe(false);
    expect(isDemoLimitError(null)).toBe(false);
    expect(demoAssetsOverflowMessage(1)).toBe("В демо можно загрузить ещё 1 подложку.");
    expect(demoAssetsOverflowMessage(2)).toBe("В демо можно загрузить ещё 2 подложки.");
    expect(parseDemoOverflowMessage("В демо можно загрузить ещё 2 подложки.")).toBe(2);
    expect(parseDemoOverflowMessage("В демо можно загрузить ещё 1 подложку.")).toBe(1);
    expect(parseDemoOverflowMessage("другое")).toBeNull();
  });
});
