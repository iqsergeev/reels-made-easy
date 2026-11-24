import { describe, expect, it } from "vitest";
import {
  FUNNEL_START,
  FUNNEL_STEPS,
  FUNNEL_TOTAL,
  backingRoom,
  buildOutcome,
  canLeaveBackings,
  clearFunnel,
  funnelStepNumber,
  migrateStep,
  readFunnel,
  adjustFunnelForTier,
  resumeFunnel,
  shouldEnterFunnel,
  writeFunnel,
} from "@/lib/new-user-funnel";

const idle = { activeBatches: 0, readyId: null, latestId: null, latestStatus: null };

describe("new user funnel rules", () => {
  it("has six steps in the order Alexandr asked for, no Instagram step", () => {
    expect(FUNNEL_STEPS).toEqual(["backings", "niche", "generate", "hooks", "build", "final"]);
    expect(FUNNEL_TOTAL).toBe(6);
    expect(funnelStepNumber("backings")).toBe(1);
    expect(funnelStepNumber("generate")).toBe(3);
    expect(funnelStepNumber("final")).toBe(6);
  });

  it("moves a saved Instagram step to hook generation", () => {
    expect(migrateStep("instagram")).toBe("generate");
    expect(migrateStep("niche")).toBe("niche");
    const mem = new Map<string, string>([
      ["hr-funnel:u9", JSON.stringify({ step: "instagram", paths: ["a"] })],
    ]);
    const kv = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
    };
    expect(readFunnel(kv, "u9")?.step).toBe("generate");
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
    writeFunnel(kv, "u1", { step: "generate", paths: ["a", "b", "c", "d"] });
    expect(readFunnel(kv, "u1")).toEqual({
      step: "generate",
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

  it("starts with the chat when there are no backings yet, and keeps an already started demo funnel", () => {
    expect(adjustFunnelForTier(FUNNEL_START, false, false).step).toBe("niche");
    expect(adjustFunnelForTier(FUNNEL_START, true, false).step).toBe("niche");
    const mid = { step: "backings" as const, paths: ["u/a.mp4"] };
    expect(adjustFunnelForTier(mid, false, false)).toEqual(mid);
    expect(adjustFunnelForTier({ step: "backings", paths: [] }, true, true).step).toBe("backings");
  });
});
