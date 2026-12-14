import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { slottedOutputsToSchedule } from "@/lib/auto-schedule.server";

describe("slotted reels without a Zernio post", () => {
  const now = Date.parse("2026-11-24T10:30:00Z");
  const rows = [
    { id: "future-none", batch_id: "b1", scheduled_for: "2026-11-26T06:00:00Z", publish_status: "none" },
    { id: "future-null", batch_id: "b1", scheduled_for: "2026-11-26T10:00:00Z", publish_status: null },
    { id: "already-scheduled", batch_id: "b1", scheduled_for: "2026-11-26T15:00:00Z", publish_status: "scheduled" },
    { id: "published", batch_id: "b1", scheduled_for: "2026-11-27T06:00:00Z", publish_status: "published" },
    { id: "past", batch_id: "b1", scheduled_for: "2026-11-24T10:00:00Z", publish_status: "none" },
    { id: "no-slot", batch_id: "b1", scheduled_for: null, publish_status: "none" },
    { id: "cut-clip", batch_id: "cuts", scheduled_for: "2026-11-27T10:00:00Z", publish_status: "none" },
  ];

  it("picks only future, unposted autopilot reels", () => {
    expect(slottedOutputsToSchedule(rows, new Set(["cuts"]), now)).toEqual(["future-none", "future-null"]);
  });

  it("re-enabling autopilot schedules reels already in the calendar", () => {
    const src = readFileSync("src/lib/gallery-autopilot.functions.ts", "utf8");
    expect(src).toMatch(/scheduleSlottedAutopilotOutputs/);
  });

  it("a moved missed reel is scheduled together with fresh ones", () => {
    const refill = readFileSync("src/lib/autopilot-refill.server.ts", "utf8");
    expect(refill).toMatch(/movedMissed = await applyReslotChanges\(missed\)/);
    expect(refill).toMatch(/\[\.\.\.wroteFresh, \.\.\.movedMissed\]/);
    // Расстановка календаря из кабинета (1.233) живёт в cabinet-plan.server.ts, загрузка только читает.
    const plan = readFileSync("src/lib/cabinet-plan.server.ts", "utf8");
    expect(plan).toMatch(/\.\.\.\[\.\.\.movedMissed\]\.filter\(\(id\) => !cutOutputs\.has\(id\)\)/);
  });

  it("refill and the cabinet calendar plan retry slotted reels that never got a Zernio post", () => {
    const refill = readFileSync("src/lib/autopilot-refill.server.ts", "utf8");
    expect(refill).toMatch(/scheduleSlottedAutopilotOutputs/);
    const plan = readFileSync("src/lib/cabinet-plan.server.ts", "utf8");
    expect(plan).toMatch(/scheduleSlottedAutopilotOutputs/);
    const enable = readFileSync("src/lib/gallery-autopilot.functions.ts", "utf8");
    const enableHandler = enable.split("if (!data.enabled)")[1] ?? "";
    const scheduleIdx = enableHandler.indexOf("scheduleSlottedAutopilotOutputs");
    const runIdx = enableHandler.indexOf("runGalleryAutopilot");
    expect(scheduleIdx).toBeGreaterThan(-1);
    expect(runIdx).toBeGreaterThan(scheduleIdx);
  });

  it("no longer deletes orphaned Zernio posts (1.470) and stores a schedule error without failing the slot", () => {
    const src = readFileSync("src/lib/auto-schedule.server.ts", "utf8");
    const start = src.indexOf("export async function scheduleSlottedAutopilotOutputs");
    expect(start).toBeGreaterThan(-1);
    const slotted = src.slice(start);
    expect(slotted).not.toMatch(/cancelOrphanedAutopilotPosts\(/);
    expect(src).toMatch(/writeScheduleError/);
    expect(src).toMatch(/status: "none"/);
    const cancel = readFileSync("src/lib/gallery-autopilot.server.ts", "utf8");
    expect(cancel).toMatch(/canClearAfterZernioCancel/);
  });
});
