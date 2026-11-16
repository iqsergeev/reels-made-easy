import { describe, expect, it } from "vitest";
import {
  CALENDAR_MAX_REELS,
  DEFAULT_SLOT_TIMES,
  LEGACY_SLOT_TIMES,
  formatSlotList,
  parsePostingSlots,
  planSlotChange,
  reslotCalendar,
  validatePostingSlots,
  addCalendarMonths,
  assignCalendarSlots,
  formatMonthTitle,
  formatSlotTime,
  groupSlotsByDay,
  monthCells,
  moscowDateKey,
  nextSlotAfter,
  slotIndexOf,
  slotAfter,
} from "@/lib/calendar-slots";

const ids = (n: number) => Array.from({ length: n }, (_, i) => ({ id: String(i + 1), scheduledFor: null }));

describe("nextSlotAfter / slotAfter", () => {
  it("uses today's remaining slots when one is still ahead", () => {
    // 16 Nov 2026, 10:00 MSK = 07:00 UTC — 09:00 already passed, next is 13:00 MSK = 10:00 UTC.
    expect(nextSlotAfter(new Date("2026-11-16T07:00:00.000Z")).toISOString()).toBe("2026-11-16T10:00:00.000Z");
  });
  it("starts at today 09:00 when morning has not arrived", () => {
    // 06:30 MSK = 03:30 UTC.
    expect(nextSlotAfter(new Date("2026-11-16T03:30:00.000Z")).toISOString()).toBe("2026-11-16T06:00:00.000Z");
  });
  it("moves to tomorrow after 18:00", () => {
    // 19:01 MSK = 16:01 UTC.
    expect(nextSlotAfter(new Date("2026-11-16T16:01:00.000Z")).toISOString()).toBe("2026-11-17T06:00:00.000Z");
  });
  it("does not use a slot that is happening right now", () => {
    expect(nextSlotAfter(new Date("2026-11-16T06:00:00.000Z")).toISOString()).toBe("2026-11-16T10:00:00.000Z");
  });
  it("walks 09:00 → 13:00 → 18:00 → next day 09:00", () => {
    expect(slotAfter(new Date("2026-11-16T06:00:00.000Z")).toISOString()).toBe("2026-11-16T10:00:00.000Z");
    expect(slotAfter(new Date("2026-11-16T10:00:00.000Z")).toISOString()).toBe("2026-11-16T15:00:00.000Z");
    expect(slotAfter(new Date("2026-11-16T15:00:00.000Z")).toISOString()).toBe("2026-11-17T06:00:00.000Z");
  });
});

describe("assignCalendarSlots", () => {
  const morning = new Date("2026-11-16T03:30:00.000Z"); // 06:30 MSK

  it("places one reel in the next free slot", () => {
    const [one] = assignCalendarSlots(ids(1), morning);
    expect(one).toEqual({ id: "1", scheduledFor: "2026-11-16T06:00:00.000Z", assigned: true });
  });

  it("places three reels on the same day when the day is still empty", () => {
    const slots = assignCalendarSlots(ids(3), morning);
    expect(slots.map((s) => s.scheduledFor)).toEqual([
      "2026-11-16T06:00:00.000Z",
      "2026-11-16T10:00:00.000Z",
      "2026-11-16T15:00:00.000Z",
    ]);
  });

  it("places a fourth reel on the next day", () => {
    const slots = assignCalendarSlots(ids(4), morning);
    expect(slots.map((s) => s.scheduledFor)).toEqual([
      "2026-11-16T06:00:00.000Z",
      "2026-11-16T10:00:00.000Z",
      "2026-11-16T15:00:00.000Z",
      "2026-11-17T06:00:00.000Z",
    ]);
  });

  it("spreads 90 reels over 30 days, three a day", () => {
    const slots = assignCalendarSlots(ids(90), morning);
    expect(slots).toHaveLength(90);
    expect(slots[0]?.scheduledFor).toBe("2026-11-16T06:00:00.000Z");
    expect(slots[2]?.scheduledFor).toBe("2026-11-16T15:00:00.000Z");
    expect(slots[3]?.scheduledFor).toBe("2026-11-17T06:00:00.000Z");
    expect(slots[89]?.scheduledFor).toBe("2026-12-15T15:00:00.000Z");
    const days = groupSlotsByDay(slots);
    expect(days).toHaveLength(30);
    expect(days.every((d) => d.items.length === 3)).toBe(true);
  });

  it("does not assign more than 90 reels", () => {
    const slots = assignCalendarSlots(ids(91), morning);
    expect(slots).toHaveLength(90);
    expect(slots.at(-1)?.id).toBe("90");
  });

  it("appends new reels after existing ones and does not reshuffle", () => {
    const first = assignCalendarSlots(ids(1), morning);
    expect(first[0]?.scheduledFor).toBe("2026-11-16T06:00:00.000Z");
    const mixed = [
      { id: "1", scheduledFor: first[0]!.scheduledFor },
      { id: "2", scheduledFor: null },
      { id: "3", scheduledFor: null },
    ];
    const next = assignCalendarSlots(mixed, new Date("2026-11-16T09:00:00.000Z"));
    expect(next.map((s) => ({ id: s.id, scheduledFor: s.scheduledFor, assigned: s.assigned }))).toEqual([
      { id: "1", scheduledFor: "2026-11-16T06:00:00.000Z", assigned: false },
      { id: "2", scheduledFor: "2026-11-16T10:00:00.000Z", assigned: true },
      { id: "3", scheduledFor: "2026-11-16T15:00:00.000Z", assigned: true },
    ]);
  });

  it("skips to tomorrow when appending after today's last slot", () => {
    const next = assignCalendarSlots(
      [
        { id: "1", scheduledFor: "2026-11-16T15:00:00.000Z" },
        { id: "2", scheduledFor: null },
      ],
      morning,
    );
    expect(next[1]).toMatchObject({ id: "2", scheduledFor: "2026-11-17T06:00:00.000Z", assigned: true });
  });

  it("starts from today's remaining slots if earlier assigned slots are already in the past", () => {
    // Last assigned was yesterday evening; now is 10:00 MSK — next is today 13:00, not yesterday.
    const next = assignCalendarSlots(
      [
        { id: "1", scheduledFor: "2026-11-15T15:00:00.000Z" },
        { id: "2", scheduledFor: null },
      ],
      new Date("2026-11-16T07:00:00.000Z"),
    );
    expect(next[1]).toMatchObject({ id: "2", scheduledFor: "2026-11-16T10:00:00.000Z", assigned: true });
    expect(next[0]?.assigned).toBe(false);
  });

  it("respects the 90-reel cap when some slots already exist", () => {
    const existing = assignCalendarSlots(ids(89), morning);
    const mixed = [
      ...existing.map((s) => ({ id: s.id, scheduledFor: s.scheduledFor })),
      { id: "90", scheduledFor: null },
      { id: "91", scheduledFor: null },
    ];
    const next = assignCalendarSlots(mixed, morning);
    expect(next).toHaveLength(90);
    expect(next.at(-1)?.id).toBe("90");
    expect(next.filter((s) => s.assigned)).toHaveLength(1);
  });
});

describe("formatSlotTime", () => {
  it("prints Moscow hours", () => {
    expect(formatSlotTime("2026-11-16T06:00:00.000Z", "ru-RU")).toMatch(/09:00/);
    expect(formatSlotTime("2026-11-16T15:00:00.000Z", "ru-RU")).toMatch(/18:00/);
  });
});

describe("month grid", () => {
  it("prints the Moscow civil date", () => {
    expect(moscowDateKey(new Date("2026-11-16T06:00:00.000Z"))).toBe("2026-11-16");
    // 15 Nov 21:30 UTC = 16 Nov 00:30 MSK.
    expect(moscowDateKey(new Date("2026-11-15T21:30:00.000Z"))).toBe("2026-11-16");
  });

  it("builds a Monday-first November 2026 grid", () => {
    const cells = monthCells(2026, 11, "2026-11-16");
    expect(cells).toHaveLength(42);
    expect(cells[0]).toMatchObject({ date: "2026-10-26", day: 26, inMonth: false, isWeekend: false, isToday: false });
    // 1 Nov 2026 is Sunday — last cell of the first week.
    expect(cells[6]).toMatchObject({ date: "2026-11-01", day: 1, inMonth: true, isWeekend: true });
    const today = cells.find((c) => c.date === "2026-11-16");
    expect(today).toMatchObject({ day: 16, inMonth: true, isToday: true, isWeekend: false });
    expect(cells.at(-1)).toMatchObject({ date: "2026-12-06", day: 6, inMonth: false, isWeekend: true });
    expect(cells.filter((c) => c.inMonth)).toHaveLength(30);
    expect(cells.filter((c) => c.isWeekend && c.inMonth).map((c) => c.day)).toEqual([1, 7, 8, 14, 15, 21, 22, 28, 29]);
  });

  it("steps months across the year boundary", () => {
    expect(addCalendarMonths(2026, 12, 1)).toEqual({ year: 2027, month: 1 });
    expect(addCalendarMonths(2027, 1, -1)).toEqual({ year: 2026, month: 12 });
  });

  it("titles the month in both languages", () => {
    expect(formatMonthTitle(2026, 11, "ru-RU")).toBe("Ноябрь 2026");
    expect(formatMonthTitle(2026, 11, "en-US")).toBe("November 2026");
  });
});

describe("slotIndexOf", () => {
  it("maps Moscow slot times to 0/1/2", () => {
    expect(slotIndexOf("2026-11-16T06:00:00.000Z")).toBe(0);
    expect(slotIndexOf("2026-11-16T10:00:00.000Z")).toBe(1);
    expect(slotIndexOf("2026-11-16T15:00:00.000Z")).toBe(2);
    expect(slotIndexOf("2026-11-16T15:30:00.000Z")).toBeNull();
    expect(slotIndexOf("nope")).toBeNull();
  });
});

describe("default and custom slots", () => {
  it("defaults to 09:00, 13:00 and 18:00 Moscow time", () => {
    expect([...DEFAULT_SLOT_TIMES]).toEqual(["09:00", "13:00", "18:00"]);
    const day = assignCalendarSlots(ids(3), new Date("2026-11-16T03:30:00.000Z"));
    expect(day.map((s) => formatSlotTime(s.scheduledFor, "ru-RU"))).toEqual(["09:00", "13:00", "18:00"]);
  });

  it("uses the user's own slots for new reels", () => {
    const own = ["08:30", "12:00", "21:15"];
    // 16 Nov 10:00 MSK: 08:30 passed → 12:00, 21:15, then tomorrow 08:30.
    const placed = assignCalendarSlots(ids(3), new Date("2026-11-16T07:00:00.000Z"), CALENDAR_MAX_REELS, own);
    expect(placed.map((s) => s.scheduledFor)).toEqual([
      "2026-11-16T09:00:00.000Z",
      "2026-11-16T18:15:00.000Z",
      "2026-11-17T05:30:00.000Z",
    ]);
    expect(nextSlotAfter(new Date("2026-11-16T18:30:00.000Z"), own).toISOString()).toBe("2026-11-17T05:30:00.000Z");
    expect(slotAfter(new Date("2026-11-16T09:00:00.000Z"), own).toISOString()).toBe("2026-11-16T18:15:00.000Z");
    expect(slotIndexOf("2026-11-16T18:15:00.000Z", own)).toBe(2);
  });

  it("appends after reels that sit on an older grid", () => {
    // Reel already in Zernio at old 19:00; new slots end at 18:00 → next is tomorrow 09:00.
    const next = assignCalendarSlots(
      [
        { id: "1", scheduledFor: "2026-11-16T16:00:00.000Z" },
        { id: "2", scheduledFor: null },
      ],
      new Date("2026-11-16T07:00:00.000Z"),
    );
    expect(next[1]?.scheduledFor).toBe("2026-11-17T06:00:00.000Z");
  });

  it("formats the slot list for the calendar note", () => {
    expect(formatSlotList(DEFAULT_SLOT_TIMES, "и")).toBe("09:00, 13:00 и 18:00");
    expect(formatSlotList(["08:30", "12:00", "21:15"], "and")).toBe("08:30, 12:00 and 21:15");
  });
});

describe("validatePostingSlots / parsePostingSlots", () => {
  it("accepts three distinct HH:MM times and sorts them", () => {
    expect(validatePostingSlots(["18:00", "9:00", "13:30"])).toEqual({ ok: true, slots: ["09:00", "13:30", "18:00"] });
    expect(validatePostingSlots(["00:00", "12:00", "23:59"])).toEqual({ ok: true, slots: ["00:00", "12:00", "23:59"] });
  });

  it("rejects wrong count, bad format and duplicates", () => {
    expect(validatePostingSlots(["09:00", "13:00"])).toEqual({ ok: false, error: "count" });
    expect(validatePostingSlots(["09:00", "13:00", "18:00", "20:00"])).toEqual({ ok: false, error: "count" });
    expect(validatePostingSlots(["24:00", "13:00", "18:00"])).toEqual({ ok: false, error: "format" });
    expect(validatePostingSlots(["09:60", "13:00", "18:00"])).toEqual({ ok: false, error: "format" });
    expect(validatePostingSlots(["9", "13:00", "18:00"])).toEqual({ ok: false, error: "format" });
    expect(validatePostingSlots(["", "13:00", "18:00"])).toEqual({ ok: false, error: "format" });
    expect(validatePostingSlots(["09:00", "9:00", "18:00"])).toEqual({ ok: false, error: "duplicate" });
  });

  it("falls back to defaults for null, a missing column or junk", () => {
    expect(parsePostingSlots(null)).toEqual(["09:00", "13:00", "18:00"]);
    expect(parsePostingSlots(undefined)).toEqual(["09:00", "13:00", "18:00"]);
    expect(parsePostingSlots(["10:00", "10:00", "11:00"])).toEqual(["09:00", "13:00", "18:00"]);
    expect(parsePostingSlots("09:00")).toEqual(["09:00", "13:00", "18:00"]);
    expect(parsePostingSlots(["20:00", "08:00", "12:00"])).toEqual(["08:00", "12:00", "20:00"]);
  });
});

describe("reslotCalendar", () => {
  // 16 Nov 2026, 10:00 MSK.
  const now = new Date("2026-11-16T07:00:00.000Z");
  const reel = (id: string, scheduledFor: string, publishStatus = "draft") => ({ id, scheduledFor, publishStatus });

  it("moves future unsent reels to the same-numbered slot on the same day", () => {
    const changes = reslotCalendar(
      [
        reel("a", "2026-11-17T06:00:00.000Z"), // 17th 09:00
        reel("b", "2026-11-17T10:00:00.000Z"), // 17th 13:00
        reel("c", "2026-11-17T15:00:00.000Z"), // 17th 18:00
        reel("d", "2026-11-18T06:00:00.000Z"), // 18th 09:00
      ],
      DEFAULT_SLOT_TIMES,
      ["08:00", "12:30", "20:00"],
      now,
    );
    expect(changes.map((c) => [c.id, c.to])).toEqual([
      ["a", "2026-11-17T05:00:00.000Z"],
      ["b", "2026-11-17T09:30:00.000Z"],
      ["c", "2026-11-17T17:00:00.000Z"],
      ["d", "2026-11-18T05:00:00.000Z"],
    ]);
  });

  it("never touches published, Zernio-scheduled or past reels", () => {
    const changes = reslotCalendar(
      [
        reel("pub", "2026-11-17T06:00:00.000Z", "published"),
        reel("zer", "2026-11-17T10:00:00.000Z", "scheduled"),
        reel("old", "2026-11-15T06:00:00.000Z"),
        reel("free", "2026-11-18T10:00:00.000Z", "failed"),
      ],
      DEFAULT_SLOT_TIMES,
      ["08:00", "12:30", "20:00"],
      now,
    );
    expect(changes).toEqual([{ id: "free", from: "2026-11-18T10:00:00.000Z", to: "2026-11-18T09:30:00.000Z" }]);
  });

  it("leaves a day alone when a new time would collide with a reel that stays", () => {
    // 17th: 13:00 is already in Zernio; moving 09:00 → 13:00 would double-book, so the day stays.
    const changes = reslotCalendar(
      [reel("a", "2026-11-17T06:00:00.000Z"), reel("z", "2026-11-17T10:00:00.000Z", "scheduled")],
      DEFAULT_SLOT_TIMES,
      ["13:00", "15:00", "18:00"],
      now,
    );
    expect(changes).toEqual([]);
  });

  it("leaves today alone when a new time has already passed", () => {
    // Today 13:00 → 08:00 is already in the past at 10:00 MSK.
    const changes = reslotCalendar(
      [reel("a", "2026-11-16T10:00:00.000Z"), reel("b", "2026-11-17T10:00:00.000Z")],
      DEFAULT_SLOT_TIMES,
      ["07:00", "08:00", "20:00"],
      now,
    );
    expect(changes.map((c) => [c.id, c.to])).toEqual([["b", "2026-11-17T05:00:00.000Z"]]);
  });

  it("ignores times that are not on the old grid and no-op changes", () => {
    expect(reslotCalendar([reel("x", "2026-11-17T06:10:00.000Z")], DEFAULT_SLOT_TIMES, LEGACY_SLOT_TIMES, now)).toEqual([]);
    expect(reslotCalendar([reel("x", "2026-11-17T06:00:00.000Z")], DEFAULT_SLOT_TIMES, DEFAULT_SLOT_TIMES, now)).toEqual([]);
  });

  it("keeps at most three reels per day after moving", () => {
    const placed = assignCalendarSlots(ids(9), new Date("2026-11-16T21:30:00.000Z"));
    const reels = placed.map((s) => reel(s.id, s.scheduledFor));
    const changes = new Map(reslotCalendar(reels, DEFAULT_SLOT_TIMES, ["07:30", "11:00", "22:00"], now).map((c) => [c.id, c.to]));
    expect(changes.size).toBe(9);
    const days = groupSlotsByDay(reels.map((r) => ({ scheduledFor: changes.get(r.id) ?? r.scheduledFor })));
    expect(days.map((d) => d.items.length)).toEqual([3, 3, 3]);
    expect(days[0]!.items.map((i) => formatSlotTime(i.scheduledFor, "ru-RU"))).toEqual(["07:30", "11:00", "22:00"]);
  });
});

describe("planSlotChange", () => {
  const now = new Date("2026-11-16T07:00:00.000Z");
  it("moves reels from the old 07/14/19 grid when the user had no own slots", () => {
    const changes = planSlotChange(
      [
        { id: "legacy", scheduledFor: "2026-11-17T11:00:00.000Z", publishStatus: "draft" }, // old 14:00
        { id: "current", scheduledFor: "2026-11-18T10:00:00.000Z", publishStatus: "draft" }, // 13:00
      ],
      null,
      ["08:00", "12:00", "20:00"],
      now,
    );
    expect(changes.map((c) => [c.id, c.to])).toEqual([
      ["legacy", "2026-11-17T09:00:00.000Z"],
      ["current", "2026-11-18T09:00:00.000Z"],
    ]);
  });

  it("maps from the user's previous slots and keeps the original times as from", () => {
    const changes = planSlotChange(
      [{ id: "a", scheduledFor: "2026-11-17T05:00:00.000Z", publishStatus: "draft" }],
      ["08:00", "12:00", "20:00"],
      ["09:00", "13:00", "18:00"],
      now,
    );
    expect(changes).toEqual([{ id: "a", from: "2026-11-17T05:00:00.000Z", to: "2026-11-17T06:00:00.000Z" }]);
  });
});

describe("assignCalendarSlots: missed reels and the cap", () => {
  // 16 Nov 2026, 22:27 MSK = 19:27 UTC.
  const evening = new Date("2026-11-16T19:27:00.000Z");
  // Old-grid slot 19:00 MSK today: already in the past at 22:27.
  const legacy1900 = "2026-11-16T16:00:00.000Z";

  it("moves an unsent reel whose time has passed to the next free slot on the user's grid", () => {
    const next = assignCalendarSlots([{ id: "1", scheduledFor: legacy1900, publishStatus: "none" }], evening);
    expect(next).toEqual([
      { id: "1", scheduledFor: "2026-11-17T06:00:00.000Z", assigned: true, movedFrom: legacy1900 },
    ]);
  });

  it("uses custom posting slots for moved reels", () => {
    const next = assignCalendarSlots(
      [{ id: "1", scheduledFor: legacy1900, publishStatus: "failed" }],
      evening,
      CALENDAR_MAX_REELS,
      ["10:30", "15:00", "20:00"],
    );
    // 10:30 MSK = 07:30 UTC tomorrow.
    expect(next[0]).toMatchObject({ scheduledFor: "2026-11-17T07:30:00.000Z", movedFrom: legacy1900 });
  });

  it("never moves published or Zernio-scheduled reels", () => {
    const next = assignCalendarSlots(
      [
        { id: "1", scheduledFor: legacy1900, publishStatus: "published" },
        { id: "2", scheduledFor: "2026-11-16T15:00:00.000Z", publishStatus: "scheduled" },
      ],
      evening,
    );
    expect(next.every((s) => !s.assigned && !s.movedFrom)).toBe(true);
  });

  it("keeps old behaviour when the publish status is unknown", () => {
    const next = assignCalendarSlots([{ id: "1", scheduledFor: legacy1900 }], evening);
    expect(next[0]).toEqual({ id: "1", scheduledFor: legacy1900, assigned: false });
  });

  it("appends a missed reel after the reels already waiting in the future", () => {
    const next = assignCalendarSlots(
      [
        { id: "old", scheduledFor: legacy1900, publishStatus: "none" },
        { id: "a", scheduledFor: "2026-11-17T06:00:00.000Z", publishStatus: "none" },
        { id: "b", scheduledFor: null, publishStatus: "none" },
      ],
      evening,
    );
    expect(next.map((s) => [s.id, s.scheduledFor])).toEqual([
      ["old", "2026-11-17T10:00:00.000Z"],
      ["a", "2026-11-17T06:00:00.000Z"],
      ["b", "2026-11-17T15:00:00.000Z"],
    ]);
  });

  it("counts only reels still ahead toward the 90 cap, so a second month gets slots", () => {
    const pastMonth = Array.from({ length: 90 }, (_, i) => ({
      id: `p${i}`,
      scheduledFor: new Date(Date.parse("2026-10-01T06:00:00.000Z") + i * 8 * 3600_000).toISOString(),
      publishStatus: "published",
    }));
    const next = assignCalendarSlots([...pastMonth, { id: "new", scheduledFor: null, publishStatus: "none" }], evening);
    expect(next.find((s) => s.id === "new")).toMatchObject({ scheduledFor: "2026-11-17T06:00:00.000Z", assigned: true });
  });

  it("leaves a missed reel on its old time when 90 reels are already ahead", () => {
    const ahead = assignCalendarSlots(ids(90), evening).map((s) => ({ ...s, publishStatus: "none" }));
    const next = assignCalendarSlots(
      [...ahead.map((s) => ({ id: s.id, scheduledFor: s.scheduledFor, publishStatus: "none" })), { id: "old", scheduledFor: legacy1900, publishStatus: "none" }],
      evening,
    );
    expect(next.find((s) => s.id === "old")).toEqual({ id: "old", scheduledFor: legacy1900, assigned: false });
  });
});
