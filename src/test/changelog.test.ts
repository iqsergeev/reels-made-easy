import { describe, expect, it } from "vitest";
import { CHANGELOG, CURRENT_VERSION, formatChangelogDate } from "@/lib/changelog";

const LONG = /[—–]/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const VERSION = /^1\.\d+$/;

describe("changelog data", () => {
  it("starts with the current version and lists newest first", () => {
    expect(CHANGELOG.length).toBeGreaterThanOrEqual(2);
    expect(CURRENT_VERSION).toEqual(CHANGELOG[0]);
    expect(CURRENT_VERSION.version).toMatch(VERSION);
    for (let i = 1; i < CHANGELOG.length; i++) {
      expect(CHANGELOG[i - 1]!.date >= CHANGELOG[i]!.date).toBe(true);
    }
  });

  it("has unique versions, valid dates and 1-3 bullets in ru and en", () => {
    const seen = new Set<string>();
    for (const entry of CHANGELOG) {
      expect(entry.version).toMatch(VERSION);
      expect(seen.has(entry.version)).toBe(false);
      seen.add(entry.version);
      expect(entry.date).toMatch(DATE);
      const [y, m, d] = entry.date.split("-").map(Number);
      const dt = new Date(Date.UTC(y!, m! - 1, d!));
      expect(dt.getUTCFullYear()).toBe(y);
      expect(dt.getUTCMonth() + 1).toBe(m);
      expect(dt.getUTCDate()).toBe(d);
      for (const lang of ["ru", "en"] as const) {
        const bullets = entry.bullets[lang];
        expect(bullets.length).toBeGreaterThanOrEqual(1);
        expect(bullets.length).toBeLessThanOrEqual(3);
        for (const line of bullets) {
          expect(line.length).toBeGreaterThan(8);
          expect(line).not.toMatch(LONG);
        }
      }
    }
  });

  it("uses only the short dash and no «партия» or owner-only wording", () => {
    const texts = CHANGELOG.flatMap((e) => [...e.bullets.ru, ...e.bullets.en]);
    expect(texts.filter((s) => LONG.test(s))).toEqual([]);
    expect(texts.filter((s) => /парти/i.test(s))).toEqual([]);
    expect(texts.filter((s) => /batch/i.test(s))).toEqual([]);
    expect(texts.filter((s) => /смотреть как пользователь/i.test(s))).toEqual([]);
    expect(texts.filter((s) => /view as a user/i.test(s))).toEqual([]);
    expect(texts.filter((s) => /реферал/i.test(s))).toEqual([]);
    expect(texts.filter((s) => /referral/i.test(s))).toEqual([]);
  });

  it("не пишет про презентацию: это не история кабинета", () => {
    const texts = CHANGELOG.flatMap((e) => [...e.bullets.ru, ...e.bullets.en]);
    expect(texts.filter((s) => /презентац|\/presentation|jarvis|джарвис/i.test(s))).toEqual([]);
  });

  it("formats dates in Russian and English without a time zone shift", () => {
    expect(formatChangelogDate("2026-11-18", "ru")).toBe("18 ноября 2026");
    expect(formatChangelogDate("2026-11-18", "en")).toBe("November 18, 2026");
    expect(formatChangelogDate("2026-01-02", "ru")).toBe("2 января 2026");
    expect(formatChangelogDate("bad", "ru")).toBe("bad");
  });
});
