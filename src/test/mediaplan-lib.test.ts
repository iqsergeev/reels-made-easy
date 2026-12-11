import { describe, expect, it } from "vitest";
import {
  countAllByDay,
  countByDay,
  countForTab,
  countPlacements,
  countdownParts,
  feedOrder,
  itemPlatforms,
  itemViews,
  libraryCounts,
  nextOut,
  planStatus,
  weekDays,
  weekStartKey,
  viewsKey,
} from "@/lib/mediaplan";
import { cabinetSectionSearch, parseCabinetSection } from "@/lib/cabinet-section";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";

const now = Date.parse("2026-11-27T12:00:00+03:00");
const base = (over: Partial<CabinetCalendarItem>): CabinetCalendarItem => ({
  id: over.id ?? "x",
  hook: "",
  caption: "",
  codeWord: "",
  reward: "",
  lang: "ru",
  kind: "regular",
  scheduledFor: "2026-11-28T09:00:00+03:00",
  publishStatus: "none",
  url: "",
  downloadUrl: "",
  ...over,
});

describe("медиаплан: расчёты", () => {
  it("неделя с понедельника по Москве", () => {
    expect(weekStartKey("2026-11-27")).toBe("2026-11-23");
    expect(weekStartKey("2026-11-23")).toBe("2026-11-23");
    expect(weekStartKey("2026-11-29")).toBe("2026-11-23");
    expect(weekDays("2026-11-23")).toEqual([
      "2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29",
    ]);
  });

  it("статусы, площадки и ближайший выход", () => {
    const planned = base({ id: "p" });
    const queued = base({ id: "q", scheduledFor: "2026-11-27T18:00:00+03:00", publishStatus: "scheduled", publications: [{ platform: "tiktok", status: "scheduled" }] });
    const out = base({ id: "o", scheduledFor: "2026-11-26T09:00:00+03:00", publishStatus: "published", publications: [{ platform: "instagram", status: "published", zernioPostId: "z1", publishedAt: "2026-11-26T09:01:00+03:00" }] });
    const missed = base({ id: "m", scheduledFor: "2026-11-27T09:00:00+03:00" });
    expect(planStatus(planned, now)).toBe("planned");
    expect(planStatus(queued, now)).toBe("queued");
    expect(planStatus(out, now)).toBe("published");
    expect(planStatus(missed, now)).toBe("missed");
    expect(itemPlatforms(planned, ["instagram"])).toEqual(["instagram"]);
    expect(itemPlatforms(planned, [])).toEqual([]);
    expect(itemPlatforms(queued, ["instagram"])).toEqual(["tiktok"]);
    expect(nextOut([planned, queued, out, missed], now)?.id).toBe("q");
    expect(countByDay([planned, queued, out], weekDays("2026-11-23"))).toEqual([0, 0, 0, 1, 1, 1, 0]);
    expect(feedOrder([out, planned, queued], now).map((i) => i.id)).toEqual(["p", "q", "o"]);
    const counts = libraryCounts([planned, queued, out, missed], now);
    expect(counts).toMatchObject({ all: 4, planned: 2, published: 1, failed: 1 });
    expect(itemViews(out, new Map([[viewsKey("z1", "instagram"), 983]]))).toBe(983);
    expect(itemViews(out, new Map())).toBeNull();
  });

  it("строка «Всего» и карточки считают выходы по площадкам, а не уникальные ролики", () => {
    const a = base({
      id: "a",
      scheduledFor: "2026-11-27T09:00:00+03:00",
      publishStatus: "scheduled",
      publications: [
        { platform: "instagram", status: "scheduled" },
        { platform: "tiktok", status: "scheduled" },
      ],
    });
    const b = base({
      id: "b",
      scheduledFor: "2026-11-27T13:00:00+03:00",
      publishStatus: "scheduled",
      publications: [
        { platform: "instagram", status: "scheduled" },
        { platform: "tiktok", status: "scheduled" },
      ],
    });
    const c = base({
      id: "c",
      scheduledFor: "2026-11-27T18:00:00+03:00",
      publishStatus: "scheduled",
      publications: [
        { platform: "instagram", status: "scheduled" },
        { platform: "tiktok", status: "scheduled" },
      ],
    });
    const days = weekDays("2026-11-23");
    const connected = ["instagram", "tiktok"] as const;
    expect(countByDay([a, b, c], days)).toEqual([0, 0, 0, 0, 3, 0, 0]);
    expect(countByDay([a, b, c], days, (it) => itemPlatforms(it, connected).includes("instagram"))).toEqual([0, 0, 0, 0, 3, 0, 0]);
    expect(countByDay([a, b, c], days, (it) => itemPlatforms(it, connected).includes("tiktok"))).toEqual([0, 0, 0, 0, 3, 0, 0]);
    expect(countAllByDay([a, b, c], days, connected)).toEqual([0, 0, 0, 0, 6, 0, 0]);
    expect(countPlacements([a, b, c], connected, (it) => true)).toBe(6);
    expect(countForTab([a, b, c], connected, "all")).toBe(6);
    expect(countForTab([a, b, c], connected, "instagram")).toBe(3);
    expect(countForTab([a, b, c], connected, "tiktok")).toBe(3);
    // Без площадок оставляем число роликов, чтобы сетка не обнулялась.
    expect(countAllByDay([base({ id: "solo", scheduledFor: "2026-11-27T09:00:00+03:00" })], days, [])).toEqual([0, 0, 0, 0, 1, 0, 0]);
    expect(countPlacements([base({ id: "solo", scheduledFor: "2026-11-27T09:00:00+03:00" })], [], () => true)).toBe(1);
  });

  it("обратный отсчёт", () => {
    expect(countdownParts((12 * 60 + 16) * 60000)).toEqual({ days: 0, hours: 12, minutes: 16 });
    expect(countdownParts(26 * 3600000)).toEqual({ days: 1, hours: 2, minutes: 0 });
  });

  it("адрес раздела: медиаплан, библиотека и старый календарь", () => {
    expect(parseCabinetSection("?section=mediaplan")).toBe("mediaplan");
    expect(parseCabinetSection("?section=calendar")).toBe("mediaplan");
    expect(parseCabinetSection("?section=library")).toBe("content");
    expect(parseCabinetSection("?section=archive")).toBe("content");
    expect(parseCabinetSection("?section=content")).toBe("content");
    expect(parseCabinetSection("?section=stats")).toBe("stats");
    expect(parseCabinetSection("?section=nope")).toBeNull();
    expect(cabinetSectionSearch("?day=2026-11-27", "mediaplan")).toBe("?day=2026-11-27&section=mediaplan");
  });
});
