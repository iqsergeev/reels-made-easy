import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  assignUnusedHooks,
  backingShortage,
  canResumeAutopilotStatus,
  codeWordsForAutopilot,
  eligibleAutopilotItems,
  hookReuseKey,
  inferBrokenAssetPaths,
  isAutopilotSourcePath,
  isBlockedAutopilotStatus,
  rotateAutopilotItems,
  takeAutopilotChunk,
  tomorrowBuffer,
  autopilotRoom,
  canRefillAssemble,
  AUTOPILOT_CHUNK,
  AUTOPILOT_STALE_MS,
  AUTOPILOT_AI_BUDGET_MS,
  AUTOPILOT_HOOKS_MIN_MS,
  AUTOPILOT_SCENARIO_MODEL,
  remainingGenerationMs,
  shouldSkipSlowHooks,
} from "@/lib/gallery-autopilot";
import { moscowDateKey, shiftMoscowDateKey, scheduledOnMoscowDay } from "@/lib/calendar-slots";

const uid = "22222222-2222-4222-8222-222222222222";

describe("gallery autopilot helpers", () => {
  it("lets the cabinet use remaining demo clips, but background refill does not", () => {
    expect(autopilotRoom({ active: true, remainingDemo: 0 })).toBe(AUTOPILOT_CHUNK);
    expect(autopilotRoom({ active: false, remainingDemo: 2 })).toBe(2);
    expect(autopilotRoom({ active: false, remainingDemo: 0 })).toBe(0);
    expect(canRefillAssemble(true)).toBe(true);
    expect(canRefillAssemble(false)).toBe(false);
  });

  it("skips funnel and foreign paths", () => {
    expect(isAutopilotSourcePath(uid, `${uid}/clip.mp4`)).toBe(true);
    expect(isAutopilotSourcePath(uid, `${uid}/funnel/clip.mp4`)).toBe(false);
    expect(isAutopilotSourcePath(uid, `other/clip.mp4`)).toBe(false);
  });

  it("keeps already used clips in the ring and skips funnel, running and broken ones", () => {
    const items = [
      { path: `${uid}/old.mp4` },
      { path: `${uid}/used.mp4` },
      { path: `${uid}/funnel/x.mp4` },
      { path: `${uid}/run.mp4` },
      { path: `${uid}/broken.mp4` },
    ];
    const now = Date.now();
    const picked = eligibleAutopilotItems({
      userId: uid,
      items,
      usedPaths: new Set([`${uid}/used.mp4`]),
      brokenPaths: new Set([`${uid}/broken.mp4`]),
      statusOf: (path) =>
        path.endsWith("run.mp4")
          ? { status: "running", startedAt: new Date(now).toISOString() }
          : { status: null, startedAt: null },
      now,
    });
    expect(picked.map((item) => item.path)).toEqual([`${uid}/old.mp4`, `${uid}/used.mp4`]);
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
    expect(backingShortage(0)).toBe(1);
    expect(backingShortage(1)).toBe(0);
    expect(backingShortage(5)).toBe(0);
  });

  it("counts pipeline leftover toward tomorrow and fills today first", () => {
    const now = new Date("2026-11-18T06:00:00Z"); // 09:00 MSK, first slot just started
    const todayOne = ["2026-11-18T06:00:00Z"];
    const buf = tomorrowBuffer({ now, slotsPerDay: 3, scheduledFor: todayOne, inPipeline: 4 });
    // today needs 2 more, 2 of the pipeline go to tomorrow, tomorrow still needs 1
    expect(buf.todayNeed).toBe(2);
    expect(buf.tomorrowReady).toBe(2);
    expect(buf.tomorrowNeed).toBe(1);
    // today's 2 are already covered by the pipeline: only tomorrow's last slot is missing
    expect(buf.assemble).toBe(1);
  });

  it("does not count a past empty slot of today as demand", () => {
    // 12:43 MSK on 24 Nov: the 09:00 slot passed empty, 13:00 and 18:00 are taken, tomorrow is full
    const now = new Date("2026-11-24T09:43:00Z");
    const scheduledFor = [
      "2026-11-24T10:00:00Z",
      "2026-11-24T15:00:00Z",
      "2026-11-25T06:00:00Z",
      "2026-11-25T10:00:00Z",
      "2026-11-25T15:00:00Z",
    ];
    const buf = tomorrowBuffer({ now, slotsPerDay: 3, slots: ["09:00", "13:00", "18:00"], scheduledFor, inPipeline: 0 });
    expect(buf.todayNeed).toBe(0);
    expect(buf.tomorrowNeed).toBe(0);
    expect(buf.assemble).toBe(0);
    // the same with default slots and no explicit times
    expect(tomorrowBuffer({ now, slotsPerDay: 3, scheduledFor, inPipeline: 0 }).assemble).toBe(0);
  });

  it("does not build again for a hole when the queue already runs far ahead", () => {
    // 12:00 MSK on 25 Nov: tomorrow (26th) has only one reel, but six more are parked on 27-28 Nov
    const now = new Date("2026-11-25T09:00:00Z");
    const scheduledFor = [
      "2026-11-25T10:00:00Z",
      "2026-11-25T15:00:00Z",
      "2026-11-26T06:00:00Z",
      "2026-11-27T06:00:00Z",
      "2026-11-27T10:00:00Z",
      "2026-11-27T15:00:00Z",
      "2026-11-28T06:00:00Z",
      "2026-11-28T10:00:00Z",
      "2026-11-28T15:00:00Z",
    ];
    const buf = tomorrowBuffer({ now, slotsPerDay: 3, slots: ["09:00", "13:00", "18:00"], scheduledFor, inPipeline: 0 });
    expect(buf.tomorrowNeed).toBe(2);
    expect(buf.assemble).toBe(0);
  });

  it("still fills a free slot that is ahead today", () => {
    // 13:30 MSK: 18:00 is free, 09:00 passed (published), tomorrow is full
    const now = new Date("2026-11-24T10:30:00Z");
    const scheduledFor = ["2026-11-24T06:00:00Z", "2026-11-25T06:00:00Z", "2026-11-25T10:00:00Z", "2026-11-25T15:00:00Z"];
    const buf = tomorrowBuffer({ now, slotsPerDay: 3, slots: ["09:00", "13:00", "18:00"], scheduledFor, inPipeline: 0 });
    expect(buf.todayNeed).toBe(1);
    expect(buf.assemble).toBe(1);
    // a reel already rendering covers it
    expect(tomorrowBuffer({ now, slotsPerDay: 3, slots: ["09:00", "13:00", "18:00"], scheduledFor, inPipeline: 1 }).assemble).toBe(0);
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

describe("round-robin rotation", () => {
  const items = [
    { path: `${uid}/a.mp4` },
    { path: `${uid}/b.mp4` },
    { path: `${uid}/c.mp4` },
  ];

  it("walks 1,2,3,1,2 after the cursor", () => {
    const first = rotateAutopilotItems({ items, cursorPath: null, need: 3 });
    expect(first.take.map((item) => item.path)).toEqual([`${uid}/a.mp4`, `${uid}/b.mp4`, `${uid}/c.mp4`]);
    expect(first.nextCursor).toBe(`${uid}/c.mp4`);
    const next = rotateAutopilotItems({ items, cursorPath: first.nextCursor, need: 3 });
    expect(next.take.map((item) => item.path)).toEqual([`${uid}/a.mp4`, `${uid}/b.mp4`, `${uid}/c.mp4`]);
    const mid = rotateAutopilotItems({ items, cursorPath: `${uid}/a.mp4`, need: 5 });
    expect(mid.take.map((item) => item.path)).toEqual([
      `${uid}/b.mp4`,
      `${uid}/c.mp4`,
      `${uid}/a.mp4`,
      `${uid}/b.mp4`,
      `${uid}/c.mp4`,
    ]);
    expect(mid.nextCursor).toBe(`${uid}/c.mp4`);
  });

  it("lets a new upload join after the current cursor", () => {
    const withNew = [...items, { path: `${uid}/d.mp4` }];
    const take = rotateAutopilotItems({ items: withNew, cursorPath: `${uid}/c.mp4`, need: 2 });
    expect(take.take.map((item) => item.path)).toEqual([`${uid}/d.mp4`, `${uid}/a.mp4`]);
  });

  it("starts from the first clip if the cursor was deleted", () => {
    const take = rotateAutopilotItems({ items, cursorPath: `${uid}/gone.mp4`, need: 1 });
    expect(take.take[0]?.path).toBe(`${uid}/a.mp4`);
  });
});

describe("unused hooks and broken files", () => {
  it("picks a hook this clip has not used yet", () => {
    const used = new Map([[`${uid}/a.mp4`, new Set([hookReuseKey("Первый хук")])]]);
    const hooks = assignUnusedHooks({
      paths: [`${uid}/a.mp4`, `${uid}/b.mp4`],
      pool: ["Первый хук", "Второй хук", "Третий хук"],
      usedByPath: used,
    });
    expect(hooks[0]).toBe("Второй хук");
    expect(hooks[1]).toBe("Первый хук");
  });

  it("maps skipped sequences back to asset paths", () => {
    expect(
      inferBrokenAssetPaths({
        assetPaths: [`${uid}/a.mp4`, `${uid}/b.mp4`, `${uid}/c.mp4`],
        outputSequences: [1, 3],
        skippedCount: 1,
      }),
    ).toEqual([`${uid}/b.mp4`]);
    expect(inferBrokenAssetPaths({ assetPaths: [`${uid}/a.mp4`], outputSequences: [1], skippedCount: 0 })).toEqual([]);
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

describe("migration 0035", () => {
  it("drops the unique path constraint, adds the cursor and broken flag, and is in the journal", () => {
    const sql = readFileSync("drizzle/migrations/0035_autopilot_rotate.sql", "utf8");
    expect(sql).toMatch(/DROP CONSTRAINT IF EXISTS reel_batch_assets_object_path_key/);
    expect(sql).toMatch(/gallery_autopilot_cursor/);
    expect(sql).toMatch(/autopilot_broken boolean NOT NULL DEFAULT false/);
    expect(sql).not.toMatch(/[\u2013\u2014]/);
    const journal = JSON.parse(readFileSync("drizzle/migrations/meta/_journal.json", "utf8")) as {
      entries: { idx: number; tag: string }[];
    };
    expect(journal.entries.find((e) => e.idx === 35)).toMatchObject({ idx: 35, tag: "0035_autopilot_rotate" });
  });
});

describe("autopilot generation budget", () => {
  it("leaves time to write the batch before a ~40s request timeout", () => {
    expect(AUTOPILOT_AI_BUDGET_MS).toBeLessThanOrEqual(25_000);
    expect(AUTOPILOT_AI_BUDGET_MS).toBeGreaterThan(AUTOPILOT_HOOKS_MIN_MS);
    expect(AUTOPILOT_SCENARIO_MODEL).not.toMatch(/gpt-6-astra/);
  });

  it("counts remaining time down to zero", () => {
    expect(remainingGenerationMs(1_000, 200)).toBe(800);
    expect(remainingGenerationMs(1_000, 1_000)).toBe(0);
    expect(remainingGenerationMs(1_000, 1_500)).toBe(0);
  });

  it("skips another AI hook call when the deadline is close", () => {
    const deadline = 10_000;
    expect(shouldSkipSlowHooks(deadline, deadline - AUTOPILOT_HOOKS_MIN_MS)).toBe(false);
    expect(shouldSkipSlowHooks(deadline, deadline - AUTOPILOT_HOOKS_MIN_MS + 1)).toBe(true);
    expect(shouldSkipSlowHooks(deadline, deadline + 1)).toBe(true);
  });
});
