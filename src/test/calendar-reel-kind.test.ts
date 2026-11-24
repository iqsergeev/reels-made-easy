import { describe, expect, it } from "vitest";
import {
  CALENDAR_REEL_KINDS,
  calendarReelChipClass,
  calendarReelDotClass,
  parseCalendarReelKind,
} from "@/lib/calendar-reel-kind";

describe("parseCalendarReelKind", () => {
  it("maps reel_batches.kind: reach, default, and future expert", () => {
    expect(parseCalendarReelKind("reach")).toBe("reach");
    expect(parseCalendarReelKind("expert")).toBe("expert");
    expect(parseCalendarReelKind("cuts")).toBe("cuts");
    expect(parseCalendarReelKind("standard")).toBe("regular");
    expect(parseCalendarReelKind(null)).toBe("regular");
    expect(parseCalendarReelKind(undefined)).toBe("regular");
    expect(parseCalendarReelKind("")).toBe("regular");
    expect(parseCalendarReelKind("other")).toBe("regular");
  });

  it("gives each type its own color class, including expert in the legend set", () => {
    expect(CALENDAR_REEL_KINDS).toEqual(["regular", "reach", "expert", "cuts"]);
    const dots = CALENDAR_REEL_KINDS.map(calendarReelDotClass);
    const chips = CALENDAR_REEL_KINDS.map(calendarReelChipClass);
    expect(new Set(dots).size).toBe(4);
    expect(new Set(chips).size).toBe(4);
    expect(calendarReelDotClass("reach")).toContain("--reel-reach");
    expect(calendarReelDotClass("regular")).toContain("--reel-regular");
    expect(calendarReelDotClass("expert")).toContain("--reel-expert");
    expect(calendarReelDotClass("cuts")).toContain("--reel-cuts");
  });
});
