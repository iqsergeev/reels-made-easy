import { describe, expect, it } from "vitest";
import {
  FLOW,
  LOOP_DURATION_SEC,
  LOOP_TAIL_PAUSE_SEC,
  TOTAL_REELS,
  loopDuration,
  processDuration,
  readyCount,
} from "@/lib/assembly-demo";

describe("assembly demo timing", () => {
  it("keeps a cycle of about 110 seconds", () => {
    expect(LOOP_DURATION_SEC).toBeCloseTo(110.9, 1);
    expect(loopDuration()).toBe(LOOP_DURATION_SEC);
    expect(processDuration(TOTAL_REELS) + LOOP_TAIL_PAUSE_SEC).toBeCloseTo(110.9, 0);
  });

  it("starts with an empty tray and lands the first reel after the first flight", () => {
    expect(readyCount(0, TOTAL_REELS)).toBe(0);
    expect(readyCount(FLOW.outputStart, TOTAL_REELS)).toBe(0);
    expect(readyCount(FLOW.outputStart + FLOW.outputDuration, TOTAL_REELS)).toBe(1);
  });

  it("reaches about 131 ready reels near 16.3s, as in the reference mid-cycle", () => {
    expect(readyCount(16.255, TOTAL_REELS)).toBe(131);
  });

  it("finishes all 900 reels at the end of the process, before the loop tail", () => {
    const end = processDuration(TOTAL_REELS);
    expect(readyCount(end - 0.001, TOTAL_REELS)).toBe(899);
    expect(readyCount(end, TOTAL_REELS)).toBe(900);
    expect(end).toBeLessThan(LOOP_DURATION_SEC);
  });
});
