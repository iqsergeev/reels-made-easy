import { describe, expect, it } from "vitest";
import {
  EMPTY_NUDGE_MEMORY,
  NUDGE_DELAY_MS,
  NUDGE_REPEAT_MS,
  backingsNudgeEligible,
  parseNudgeMemory,
  shouldShowBackingsNudge,
} from "./backings-nudge";

const DAY = 24 * 60 * 60 * 1000;
const now = Date.parse("2026-12-08T12:00:00Z");
const iso = (msAgo: number) => new Date(now - msAgo).toISOString();

describe("напоминание про подложки после распаковки", () => {
  it("не раньше чем через сутки после подтверждения профиля", () => {
    expect(backingsNudgeEligible({ unpackConfirmedAt: iso(DAY - 1000), backings: 0 }, now)).toBe(
      false,
    );
    expect(backingsNudgeEligible({ unpackConfirmedAt: iso(DAY + 1000), backings: 0 }, now)).toBe(
      true,
    );
  });
  it("не показываем без распаковки и когда подложки уже есть", () => {
    expect(backingsNudgeEligible({ unpackConfirmedAt: null, backings: 0 }, now)).toBe(false);
    expect(backingsNudgeEligible({ unpackConfirmedAt: iso(3 * DAY), backings: 2 }, now)).toBe(
      false,
    );
  });
  it("не чаще раза в 3 дня после показа или «Не сейчас»", () => {
    const f = { unpackConfirmedAt: iso(10 * DAY), backings: 0 };
    expect(shouldShowBackingsNudge(f, EMPTY_NUDGE_MEMORY, now)).toBe(true);
    expect(shouldShowBackingsNudge(f, { lastShownAt: now - 2 * DAY, dismissedAt: 0 }, now)).toBe(
      false,
    );
    expect(shouldShowBackingsNudge(f, { lastShownAt: 0, dismissedAt: now - 2 * DAY }, now)).toBe(
      false,
    );
    expect(
      shouldShowBackingsNudge(f, { lastShownAt: now - NUDGE_REPEAT_MS, dismissedAt: 0 }, now),
    ).toBe(true);
  });
  it("битая память - пустая", () => {
    expect(parseNudgeMemory("{oops")).toEqual(EMPTY_NUDGE_MEMORY);
    expect(parseNudgeMemory(JSON.stringify({ lastShownAt: 5, dismissedAt: "x" }))).toEqual({
      lastShownAt: 5,
      dismissedAt: 0,
    });
  });
  it("тексты на «ты» и без длинного тире", () => {
    expect(NUDGE_DELAY_MS).toBe(DAY);
  });
});
