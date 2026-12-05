import { describe, expect, it } from "vitest";
import {
  formatLibraryDayDate,
  formatLibraryDayLabel,
  groupLibraryByCreatedDay,
  libraryDayKey,
  libraryDayKind,
  sortLibraryByCreatedAt,
} from "@/lib/library-groups";

const TZ = "Europe/Moscow";
const UTC = "UTC";
const LA = "America/Los_Angeles";

const labelsRu = { locale: "ru-RU", todayLabel: "Сегодня", yesterdayLabel: "Вчера", timeZone: TZ };
const labelsEn = { locale: "en-US", todayLabel: "Today", yesterdayLabel: "Yesterday", timeZone: TZ };

const item = (id: string, createdAt: string, scheduledFor = "") => ({ id, createdAt, scheduledFor });

describe("сортировка «Библиотеки» по дате создания", () => {
  it("новые сверху, без createdAt берёт слот, пустые - в конец", () => {
    const sorted = sortLibraryByCreatedAt([
      item("old", "2026-12-01T10:00:00+03:00"),
      item("new", "2026-12-05T18:00:00+03:00"),
      { id: "slot", scheduledFor: "2026-12-04T12:00:00+03:00" },
      { id: "empty", scheduledFor: "" },
    ]);
    expect(sorted.map((it) => it.id)).toEqual(["new", "slot", "old", "empty"]);
  });

  it("при одной дате стабильно сортирует по id", () => {
    const at = "2026-12-05T12:00:00+03:00";
    expect(sortLibraryByCreatedAt([item("b", at), item("a", at)]).map((it) => it.id)).toEqual([
      "a",
      "b",
    ]);
  });
});

describe("локальный день: полночь и часовой пояс", () => {
  // 2026-12-05 00:00 МСК = 2026-12-04 21:00 UTC
  const moscowMidnight = Date.parse("2026-12-04T21:00:00Z");
  const justBefore = Date.parse("2026-12-04T20:59:59Z");

  it("полночь в Москве - уже 5 декабря, в UTC ещё 4-е", () => {
    expect(libraryDayKey(moscowMidnight, TZ)).toBe("2026-12-05");
    expect(libraryDayKey(justBefore, TZ)).toBe("2026-12-04");
    expect(libraryDayKey(moscowMidnight, UTC)).toBe("2026-12-04");
    expect(libraryDayKey(justBefore, UTC)).toBe("2026-12-04");
  });

  it("тот же момент в Лос-Анджелесе остаётся 4 декабря (UTC-8)", () => {
    expect(libraryDayKey(moscowMidnight, LA)).toBe("2026-12-04");
    // 2026-12-05 00:00 в LA = 2026-12-05 08:00 UTC
    expect(libraryDayKey(Date.parse("2026-12-05T08:00:00Z"), LA)).toBe("2026-12-05");
    expect(libraryDayKey(Date.parse("2026-12-05T07:59:59Z"), LA)).toBe("2026-12-04");
  });

  it("«Сегодня» и «Вчера» считаются по локальному дню now, а не по UTC", () => {
    const now = Date.parse("2026-12-05T00:30:00+03:00");
    expect(libraryDayKind("2026-12-05", now, TZ)).toBe("today");
    expect(libraryDayKind("2026-12-04", now, TZ)).toBe("yesterday");
    expect(libraryDayKind("2026-12-03", now, TZ)).toBe("date");
    // В UTC это ещё 4 декабря 21:30 - «сегодня» там 4-е, «вчера» 3-е
    expect(libraryDayKind("2026-12-04", now, UTC)).toBe("today");
    expect(libraryDayKind("2026-12-03", now, UTC)).toBe("yesterday");
    expect(libraryDayKind("2026-12-05", now, UTC)).toBe("date");
  });
});

describe("подписи дней", () => {
  const now = Date.parse("2026-12-05T12:00:00+03:00");

  it("русский: Сегодня, Вчера, «4 декабря», другой год с годом", () => {
    expect(formatLibraryDayLabel("2026-12-05", now, labelsRu)).toBe("Сегодня");
    expect(formatLibraryDayLabel("2026-12-04", now, labelsRu)).toBe("Вчера");
    expect(formatLibraryDayDate("2026-12-03", now, "ru-RU", TZ)).toBe("3 декабря");
    expect(formatLibraryDayDate("2025-12-04", now, "ru-RU", TZ)).toBe("4 декабря 2025");
  });

  it("английский: Today, Yesterday и дата", () => {
    expect(formatLibraryDayLabel("2026-12-05", now, labelsEn)).toBe("Today");
    expect(formatLibraryDayLabel("2026-12-04", now, labelsEn)).toBe("Yesterday");
    expect(formatLibraryDayDate("2026-12-03", now, "en-US", TZ)).toBe("December 3");
    expect(formatLibraryDayDate("2025-12-04", now, "en-US", TZ)).toBe("December 4, 2025");
  });
});

describe("группировка по дням", () => {
  const now = Date.parse("2026-12-05T21:00:00+03:00");

  it("после сортировки собирает дни без повтора заголовка", () => {
    const items = sortLibraryByCreatedAt([
      item("t1", "2026-12-05T18:00:00+03:00"),
      item("t2", "2026-12-05T01:00:00+03:00"),
      item("y1", "2026-12-04T23:59:00+03:00"),
      item("y2", "2026-12-04T00:00:00+03:00"),
      item("d3", "2026-12-03T12:00:00+03:00"),
      item("old", "2025-12-04T12:00:00+03:00"),
    ]);
    const groups = groupLibraryByCreatedDay(items, { nowMs: now, ...labelsRu });
    expect(groups.map((g) => [g.label, g.items.map((it) => it.id)])).toEqual([
      ["Сегодня", ["t1", "t2"]],
      ["Вчера", ["y1", "y2"]],
      ["3 декабря", ["d3"]],
      ["4 декабря 2025", ["old"]],
    ]);
  });

  it("при догрузке того же дня заголовок не дублируется", () => {
    const today = Array.from({ length: 26 }, (_, i) =>
      item(`t${String(i).padStart(2, "0")}`, `2026-12-05T${String(20 - (i % 12)).padStart(2, "0")}:00:00+03:00`),
    );
    const yesterday = [item("y", "2026-12-04T12:00:00+03:00")];
    const all = sortLibraryByCreatedAt([...today, ...yesterday]);
    const firstPage = groupLibraryByCreatedDay(all.slice(0, 24), { nowMs: now, ...labelsRu });
    const afterMore = groupLibraryByCreatedDay(all.slice(0, 48), { nowMs: now, ...labelsRu });
    expect(firstPage.map((g) => g.label)).toEqual(["Сегодня"]);
    expect(firstPage[0]?.items).toHaveLength(24);
    expect(afterMore.map((g) => g.label)).toEqual(["Сегодня", "Вчера"]);
    expect(afterMore.filter((g) => g.label === "Сегодня")).toHaveLength(1);
    expect(afterMore[0]?.items).toHaveLength(26);
  });

  it("ролики вокруг полуночи попадают в разные дни своей зоны", () => {
    const items = sortLibraryByCreatedAt([
      item("after", "2026-12-04T21:00:00Z"), // 05.12 00:00 МСК
      item("before", "2026-12-04T20:59:59Z"), // 04.12 23:59 МСК
    ]);
    const moscow = groupLibraryByCreatedDay(items, { nowMs: Date.parse("2026-12-05T00:30:00+03:00"), ...labelsRu });
    expect(moscow.map((g) => [g.label, g.items[0]?.id])).toEqual([
      ["Сегодня", "after"],
      ["Вчера", "before"],
    ]);
    const utc = groupLibraryByCreatedDay(items, {
      nowMs: Date.parse("2026-12-05T00:30:00+03:00"),
      locale: "en-US",
      todayLabel: "Today",
      yesterdayLabel: "Yesterday",
      timeZone: UTC,
    });
    expect(utc).toHaveLength(1);
    expect(utc[0]?.label).toBe("Today");
    expect(utc[0]?.items.map((it) => it.id)).toEqual(["after", "before"]);
  });
});
