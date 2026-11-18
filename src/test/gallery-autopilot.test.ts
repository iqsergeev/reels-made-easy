import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  backingShortage,
  canResumeAutopilotStatus,
  codeWordsForAutopilot,
  eligibleAutopilotItems,
  isAutopilotSourcePath,
  isBlockedAutopilotStatus,
  takeAutopilotChunk,
  tomorrowBuffer,
  AUTOPILOT_CHUNK,
  AUTOPILOT_STALE_MS,
} from "@/lib/gallery-autopilot";
import { moscowDateKey, shiftMoscowDateKey, scheduledOnMoscowDay } from "@/lib/calendar-slots";

const uid = "22222222-2222-4222-8222-222222222222";

describe("gallery autopilot helpers", () => {
  it("skips funnel and foreign paths", () => {
    expect(isAutopilotSourcePath(uid, `${uid}/clip.mp4`)).toBe(true);
    expect(isAutopilotSourcePath(uid, `${uid}/funnel/clip.mp4`)).toBe(false);
    expect(isAutopilotSourcePath(uid, `other/clip.mp4`)).toBe(false);
  });

  it("takes already uploaded unused clips and skips used or running ones", () => {
    const items = [
      { path: `${uid}/old.mp4` },
      { path: `${uid}/used.mp4` },
      { path: `${uid}/funnel/x.mp4` },
      { path: `${uid}/run.mp4` },
    ];
    const now = Date.now();
    const picked = eligibleAutopilotItems({
      userId: uid,
      items,
      usedPaths: new Set([`${uid}/used.mp4`]),
      statusOf: (path) =>
        path.endsWith("run.mp4")
          ? { status: "running", startedAt: new Date(now).toISOString() }
          : { status: null, startedAt: null },
      now,
    });
    expect(picked.map((item) => item.path)).toEqual([`${uid}/old.mp4`]);
  });

  it("lets a stale running clip be taken again", () => {
    expect(isBlockedAutopilotStatus("running", new Date(Date.now() - AUTOPILOT_STALE_MS - 1000).toISOString())).toBe(false);
    expect(canResumeAutopilotStatus("failed", null)).toBe(true);
    expect(canResumeAutopilotStatus(null, null)).toBe(true);
  });

  it("chunks by the regular batch size", () => {
    const items = [1, 2, 3, 4, 5];
    expect(takeAutopilotChunk(items, 10)).toEqual({ take: [1, 2, 3], leftover: 2 });
    expect(AUTOPILOT_CHUNK).toBe(3);
  });

  it("uses a saved single code word and skips per-reel mode", () => {
    expect(codeWordsForAutopilot("none", "ГАЙД", "прайс", 2)).toEqual({
      mode: "none",
      words: ["", ""],
      rewards: ["", ""],
    });
    expect(codeWordsForAutopilot("single", "гид", "прайс-лист", 2)).toEqual({
      mode: "single",
      words: ["ГИД", "ГИД"],
      rewards: ["прайс-лист", "прайс-лист"],
    });
    expect(codeWordsForAutopilot("per_reel", "ГИД", "прайс", 2).mode).toBe("none");
  });
});

describe("tomorrow buffer", () => {
  it("prepares tomorrow after today's slots are filled", () => {
    // 21:00 MSK on 18 Nov 2026 = 18:00 UTC
    const now = new Date("2026-11-18T18:00:00Z");
    expect(moscowDateKey(now)).toBe("2026-11-18");
    expect(shiftMoscowDateKey("2026-11-18", 1)).toBe("2026-11-19");
    const today = ["2026-11-18T06:00:00Z", "2026-11-18T10:00:00Z", "2026-11-18T15:00:00Z"];
    const buf = tomorrowBuffer({ now, slotsPerDay: 3, scheduledFor: today, inPipeline: 0 });
    expect(buf.scheduledToday).toBe(3);
    expect(buf.todayNeed).toBe(0);
    expect(buf.tomorrowNeed).toBe(3);
    expect(buf.assemble).toBe(3);
    expect(backingShortage(buf.assemble, 1)).toBe(2);
    expect(backingShortage(buf.assemble, 5)).toBe(0);
  });

  it("counts pipeline leftover toward tomorrow and fills today first", () => {
    const now = new Date("2026-11-18T06:00:00Z"); // 09:00 MSK, first slot just started
    const todayOne = ["2026-11-18T06:00:00Z"];
    const buf = tomorrowBuffer({ now, slotsPerDay: 3, scheduledFor: todayOne, inPipeline: 4 });
    // today needs 2 more, 2 of the pipeline go to tomorrow, tomorrow still needs 1
    expect(buf.todayNeed).toBe(2);
    expect(buf.tomorrowReady).toBe(2);
    expect(buf.tomorrowNeed).toBe(1);
    expect(buf.assemble).toBe(3);
  });

  it("sees a reel already parked on tomorrow", () => {
    expect(scheduledOnMoscowDay("2026-11-18T21:00:00Z", "2026-11-19")).toBe(true); // 00:00+3
    const now = new Date("2026-11-18T18:00:00Z");
    const buf = tomorrowBuffer({
      now,
      slotsPerDay: 3,
      scheduledFor: ["2026-11-18T15:00:00Z", "2026-11-18T21:00:00Z"],
      inPipeline: 0,
    });
    expect(buf.scheduledTomorrow).toBe(1);
    expect(buf.tomorrowReady).toBe(1);
    expect(buf.tomorrowNeed).toBe(2);
  });
});

describe("migration 0033", () => {
  it("adds the profile flag, RPC and backing status columns, and is in the journal", () => {
    const sql = readFileSync("drizzle/migrations/0033_gallery_autopilot.sql", "utf8");
    expect(sql).toMatch(/gallery_autopilot boolean NOT NULL DEFAULT true/);
    expect(sql).toMatch(/set_profile_gallery_autopilot/);
    expect(sql).toMatch(/autopilot_status/);
    expect(sql).not.toMatch(/[\u2013\u2014]/);
    const journal = JSON.parse(readFileSync("drizzle/migrations/meta/_journal.json", "utf8")) as {
      entries: { idx: number; tag: string }[];
    };
    expect(journal.entries.find((e) => e.idx === 33)).toMatchObject({ idx: 33, tag: "0033_gallery_autopilot" });
  });
});
