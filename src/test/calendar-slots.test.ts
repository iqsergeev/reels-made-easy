import { describe, expect, it } from "vitest";
import {
  CALENDAR_MAX_REELS,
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
    // 16 Nov 2026, 10:00 MSK = 07:00 UTC — 07:00 already passed, next is 14:00 MSK = 11:00 UTC.
    expect(nextSlotAfter(new Date("2026-11-16T07:00:00.000Z")).toISOString()).toBe("2026-11-16T11:00:00.000Z");
  });
  it("starts at today 07:00 when morning has not arrived", () => {
    // 06:30 MSK = 03:30 UTC.
    expect(nextSlotAfter(new Date("2026-11-16T03:30:00.000Z")).toISOString()).toBe("2026-11-16T04:00:00.000Z");
  });
  it("moves to tomorrow after 19:00", () => {
    // 19:01 MSK = 16:01 UTC.
    expect(nextSlotAfter(new Date("2026-11-16T16:01:00.000Z")).toISOString()).toBe("2026-11-17T04:00:00.000Z");
  });
  it("does not use a slot that is happening right now", () => {
    expect(nextSlotAfter(new Date("2026-11-16T04:00:00.000Z")).toISOString()).toBe("2026-11-16T11:00:00.000Z");
  });
  it("walks 07:00 → 14:00 → 19:00 → next day 07:00", () => {
    expect(slotAfter(new Date("2026-11-16T04:00:00.000Z")).toISOString()).toBe("2026-11-16T11:00:00.000Z");
    expect(slotAfter(new Date("2026-11-16T11:00:00.000Z")).toISOString()).toBe("2026-11-16T16:00:00.000Z");
    expect(slotAfter(new Date("2026-11-16T16:00:00.000Z")).toISOString()).toBe("2026-11-17T04:00:00.000Z");
  });
});

describe("assignCalendarSlots", () => {
  const morning = new Date("2026-11-16T03:30:00.000Z"); // 06:30 MSK

  it("places one reel in the next free slot", () => {
    const [one] = assignCalendarSlots(ids(1), morning);
    expect(one).toEqual({ id: "1", scheduledFor: "2026-11-16T04:00:00.000Z", assigned: true });
  });

  it("places three reels on the same day when the day is still empty", () => {
    const slots = assignCalendarSlots(ids(3), morning);
    expect(slots.map((s) => s.scheduledFor)).toEqual([
      "2026-11-16T04:00:00.000Z",
      "2026-11-16T11:00:00.000Z",
      "2026-11-16T16:00:00.000Z",
    ]);
  });

  it("places a fourth reel on the next day", () => {
    const slots = assignCalendarSlots(ids(4), morning);
    expect(slots.map((s) => s.scheduledFor)).toEqual([
      "2026-11-16T04:00:00.000Z",
      "2026-11-16T11:00:00.000Z",
      "2026-11-16T16:00:00.000Z",
      "2026-11-17T04:00:00.000Z",
    ]);
  });

  it("spreads 90 reels over 30 days, three a day", () => {
    const slots = assignCalendarSlots(ids(90), morning);
    expect(slots).toHaveLength(90);
    expect(slots[0]?.scheduledFor).toBe("2026-11-16T04:00:00.000Z");
    expect(slots[2]?.scheduledFor).toBe("2026-11-16T16:00:00.000Z");
    expect(slots[3]?.scheduledFor).toBe("2026-11-17T04:00:00.000Z");
    expect(slots[89]?.scheduledFor).toBe("2026-12-15T16:00:00.000Z");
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
    expect(first[0]?.scheduledFor).toBe("2026-11-16T04:00:00.000Z");
    const mixed = [
      { id: "1", scheduledFor: first[0]!.scheduledFor },
      { id: "2", scheduledFor: null },
      { id: "3", scheduledFor: null },
    ];
    const next = assignCalendarSlots(mixed, new Date("2026-11-16T10:00:00.000Z"));
    expect(next.map((s) => ({ id: s.id, scheduledFor: s.scheduledFor, assigned: s.assigned }))).toEqual([
      { id: "1", scheduledFor: "2026-11-16T04:00:00.000Z", assigned: false },
      { id: "2", scheduledFor: "2026-11-16T11:00:00.000Z", assigned: true },
      { id: "3", scheduledFor: "2026-11-16T16:00:00.000Z", assigned: true },
    ]);
  });

  it("skips to tomorrow when appending after today's last slot", () => {
    const next = assignCalendarSlots(
      [
        { id: "1", scheduledFor: "2026-11-16T16:00:00.000Z" },
        { id: "2", scheduledFor: null },
      ],
      morning,
    );
    expect(next[1]).toMatchObject({ id: "2", scheduledFor: "2026-11-17T04:00:00.000Z", assigned: true });
  });

  it("starts from today's remaining slots if earlier assigned slots are already in the past", () => {
    // Last assigned was yesterday evening; now is 10:00 MSK — next is today 14:00, not yesterday.
    const next = assignCalendarSlots(
      [
        { id: "1", scheduledFor: "2026-11-15T16:00:00.000Z" },
        { id: "2", scheduledFor: null },
      ],
      new Date("2026-11-16T07:00:00.000Z"),
    );
    expect(next[1]).toMatchObject({ id: "2", scheduledFor: "2026-11-16T11:00:00.000Z", assigned: true });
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
    expect(formatSlotTime("2026-11-16T04:00:00.000Z", "ru-RU")).toMatch(/07:00/);
    expect(formatSlotTime("2026-11-16T16:00:00.000Z", "ru-RU")).toMatch(/19:00/);
  });
});

describe("month grid", () => {
  it("prints the Moscow civil date", () => {
    expect(moscowDateKey(new Date("2026-11-16T04:00:00.000Z"))).toBe("2026-11-16");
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
    expect(slotIndexOf("2026-11-16T04:00:00.000Z")).toBe(0);
    expect(slotIndexOf("2026-11-16T11:00:00.000Z")).toBe(1);
    expect(slotIndexOf("2026-11-16T16:00:00.000Z")).toBe(2);
    expect(slotIndexOf("2026-11-16T16:30:00.000Z")).toBeNull();
    expect(slotIndexOf("nope")).toBeNull();
  });
});
