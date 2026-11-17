import { describe, expect, it } from "vitest";
import {
  FUNNEL_START,
  FUNNEL_STEPS,
  backingRoom,
  buildOutcome,
  canLeaveBackings,
  clearFunnel,
  funnelStepNumber,
  readFunnel,
  resumeFunnel,
  shouldEnterFunnel,
  writeFunnel,
} from "@/lib/new-user-funnel";

const idle = { activeBatches: 0, readyId: null, latestId: null, latestStatus: null };

describe("new user funnel rules", () => {
  it("has seven steps in the order Alexandr asked for", () => {
    expect(FUNNEL_STEPS).toEqual([
      "backings",
      "niche",
      "instagram",
      "generate",
      "hooks",
      "build",
      "final",
    ]);
    expect(funnelStepNumber("backings")).toBe(1);
    expect(funnelStepNumber("final")).toBe(7);
  });

  it("needs 1 to 3 base videos on step 1", () => {
    expect(canLeaveBackings(0)).toBe(false);
    expect(canLeaveBackings(1)).toBe(true);
    expect(canLeaveBackings(3)).toBe(true);
    expect(canLeaveBackings(4)).toBe(false);
    expect(backingRoom(1, 1)).toBe(1);
    expect(backingRoom(3, 0)).toBe(0);
    expect(backingRoom(2, 2)).toBe(0);
  });

  it("enters the funnel only for new users or a funnel already started", () => {
    expect(shouldEnterFunnel({ saved: null, niche: null, hasBatch: false })).toBe(true);
    // Уже прошёл онбординг: ниша есть - в воронку не отправляем.
    expect(shouldEnterFunnel({ saved: null, niche: "expert", hasBatch: false })).toBe(false);
    expect(shouldEnterFunnel({ saved: null, niche: null, hasBatch: true })).toBe(false);
    expect(
      shouldEnterFunnel({ saved: { step: "build", paths: [] }, niche: "expert", hasBatch: true }),
    ).toBe(true);
  });

  it("stores the step per user and survives junk", () => {
    const mem = new Map<string, string>();
    const kv = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
    };
    expect(readFunnel(kv, "u1")).toBeNull();
    writeFunnel(kv, "u1", { step: "instagram", paths: ["a", "b", "c", "d"] });
    expect(readFunnel(kv, "u1")).toEqual({
      step: "instagram",
      paths: ["a", "b", "c"],
      readyBefore: null,
      latestBefore: null,
    });
    expect(readFunnel(kv, "u2")).toBeNull();
    expect(readFunnel(kv, null)).toBeNull();
    mem.set("hr-funnel:u3", "{oops");
    expect(readFunnel(kv, "u3")).toBeNull();
    mem.set("hr-funnel:u4", JSON.stringify({ step: "nope" }));
    expect(readFunnel(kv, "u4")).toBeNull();
    clearFunnel(kv, "u1");
    expect(readFunnel(kv, "u1")).toBeNull();
  });

  it("resumes on the right step after a reload", () => {
    expect(resumeFunnel(null, idle)).toEqual(FUNNEL_START);
    expect(resumeFunnel({ step: "hooks", paths: ["a"] }, idle).step).toBe("generate");
    expect(resumeFunnel({ step: "niche", paths: ["a"] }, idle).step).toBe("niche");
    const building = {
      step: "build" as const,
      paths: ["a"],
      readyBefore: null,
      latestBefore: null,
    };
    expect(
      resumeFunnel(building, { ...idle, activeBatches: 1, latestId: "b1", latestStatus: "queued" })
        .step,
    ).toBe("build");
    expect(
      resumeFunnel(building, { ...idle, readyId: "b1", latestId: "b1", latestStatus: "ready" })
        .step,
    ).toBe("final");
  });

  it("tells when the build started in the funnel is ready or failed", () => {
    const st = { readyBefore: null, latestBefore: null };
    expect(buildOutcome(st, idle)).toBe("working");
    expect(buildOutcome(st, { ...idle, activeBatches: 1 })).toBe("working");
    expect(
      buildOutcome(st, { ...idle, readyId: "b1", latestId: "b1", latestStatus: "ready" }),
    ).toBe("ready");
    expect(buildOutcome(st, { ...idle, latestId: "b1", latestStatus: "failed" })).toBe("failed");
    // Старая готовая партия не считается новой.
    expect(
      buildOutcome(
        { readyBefore: "old", latestBefore: "old" },
        { ...idle, readyId: "old", latestId: "old", latestStatus: "ready" },
      ),
    ).toBe("working");
  });
});
