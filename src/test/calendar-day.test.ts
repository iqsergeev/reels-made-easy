import { describe, expect, it } from "vitest";
import { calendarDaySearch, isCalendarDayKey, parseCalendarDay } from "@/lib/calendar-day";
import { groupSlotsByDay, moscowDateKey } from "@/lib/calendar-slots";

describe("calendar day search param", () => {
  it("reads a valid Moscow civil date and ignores junk", () => {
    expect(parseCalendarDay("?day=2026-11-16")).toBe("2026-11-16");
    expect(parseCalendarDay("day=2026-11-16&studio=reach")).toBe("2026-11-16");
    expect(parseCalendarDay("?studio=reach")).toBeNull();
    expect(parseCalendarDay("?day=2026-11-31")).toBeNull();
    expect(parseCalendarDay("?day=16.11.2026")).toBeNull();
    expect(isCalendarDayKey("2026-02-29")).toBe(false);
    expect(isCalendarDayKey("2028-02-29")).toBe(true);
  });

  it("keeps other params when opening or closing a day", () => {
    expect(calendarDaySearch("?studio=reach", "2026-11-16")).toBe("?studio=reach&day=2026-11-16");
    expect(calendarDaySearch("?studio=reach&day=2026-11-16", null)).toBe("?studio=reach");
    expect(calendarDaySearch("?day=2026-11-16", null)).toBe("");
  });
});

describe("Moscow date keys do not shift to UTC", () => {
  it("keeps early and late Moscow hours on the Moscow day", () => {
    // 16 Nov 00:30 MSK = 15 Nov 21:30 UTC
    expect(moscowDateKey(new Date("2026-11-15T21:30:00.000Z"))).toBe("2026-11-16");
    // 16 Nov 23:30 MSK = 16 Nov 20:30 UTC
    expect(moscowDateKey(new Date("2026-11-16T20:30:00.000Z"))).toBe("2026-11-16");
    const days = groupSlotsByDay([
      { scheduledFor: "2026-11-15T21:30:00.000Z" },
      { scheduledFor: "2026-11-16T20:30:00.000Z" },
    ]);
    expect(days).toHaveLength(1);
    expect(days[0]?.date).toBe("2026-11-16");
    expect(days[0]?.items).toHaveLength(2);
  });
});
