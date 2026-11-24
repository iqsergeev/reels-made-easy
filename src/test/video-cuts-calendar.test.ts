import { describe, expect, it } from "vitest";
import { pickFreeSlots } from "@/lib/video-cuts-calendar";

// 24 ноября 2026, 10:00 по Москве (07:00 UTC). Слоты 09:00 / 13:00 / 18:00 МСК.
const now = new Date("2026-11-24T07:00:00.000Z");
const slots = ["09:00", "13:00", "18:00"];

describe("pickFreeSlots", () => {
  it("takes the nearest free slots after now, skipping taken ones", () => {
    const got = pickFreeSlots({
      occupied: ["2026-11-24T10:00:00.000Z"], // 13:00 МСК занято
      start: now,
      count: 3,
      slots,
      now,
    });
    expect(got).toEqual([
      "2026-11-24T15:00:00.000Z", // 18:00
      "2026-11-25T06:00:00.000Z", // завтра 09:00
      "2026-11-25T10:00:00.000Z", // завтра 13:00
    ]);
  });

  it("uses the picked slot itself when it is free, then the next free ones", () => {
    const start = new Date("2026-11-26T10:00:00.000Z"); // 26-е, 13:00 МСК
    expect(pickFreeSlots({ occupied: [], start, count: 2, slots, now })).toEqual([
      "2026-11-26T10:00:00.000Z",
      "2026-11-26T15:00:00.000Z",
    ]);
    expect(
      pickFreeSlots({ occupied: ["2026-11-26T10:00:00.000Z"], start, count: 1, slots, now }),
    ).toEqual(["2026-11-26T15:00:00.000Z"]);
  });

  it("never returns a past slot even if start is in the past", () => {
    const got = pickFreeSlots({
      occupied: [],
      start: new Date("2026-11-20T06:00:00.000Z"),
      count: 1,
      slots,
      now,
    });
    expect(got).toEqual(["2026-11-24T10:00:00.000Z"]);
  });

  it("stops at the calendar limit", () => {
    expect(
      pickFreeSlots({
        occupied: ["2026-11-24T10:00:00.000Z"],
        start: now,
        count: 3,
        slots,
        now,
        max: 2,
      }),
    ).toEqual(["2026-11-24T15:00:00.000Z"]);
  });
});

import { usedVideosFromBatches } from "@/lib/demo-limit";

describe("cuts batches and the demo limit", () => {
  it("does not count the service batch of video cuts", () => {
    expect(
      usedVideosFromBatches([
        { source_count: 2, status: "ready", kind: "standard" },
        { source_count: 1, status: "ready", kind: "cuts" },
      ]),
    ).toBe(2);
  });
});
