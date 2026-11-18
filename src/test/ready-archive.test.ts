import { describe, expect, it } from "vitest";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";
import {
  isPublishedReel,
  olderPageCount,
  publishedStamp,
  sliceOlderPage,
  sortArchiveItems,
  splitLibraryItems,
  splitRecentAndOlder,
} from "@/lib/ready-archive";

function item(partial: Partial<CabinetCalendarItem> & Pick<CabinetCalendarItem, "id">): CabinetCalendarItem {
  return {
    hook: "Хук",
    caption: "Подпись",
    codeWord: "",
    reward: "",
    lang: "ru",
    kind: "regular",
    scheduledFor: "2026-11-18T09:00:00+03:00",
    publishStatus: "none",
    url: `https://x/${partial.id}.mp4`,
    downloadUrl: `https://x/${partial.id}.dl.mp4`,
    ...partial,
  };
}

describe("isPublishedReel and publishedStamp", () => {
  it("treats aggregate published and a single published network as archived", () => {
    expect(isPublishedReel(item({ id: "a", publishStatus: "published" }))).toBe(true);
    expect(
      isPublishedReel(
        item({
          id: "b",
          publishStatus: "scheduled",
          publications: [{ platform: "instagram", status: "published", publishedAt: "2026-11-18T10:00:00+03:00" }],
        }),
      ),
    ).toBe(true);
    expect(isPublishedReel(item({ id: "c", publishStatus: "scheduled" }))).toBe(false);
    expect(isPublishedReel(item({ id: "d", publishStatus: "none" }))).toBe(false);
  });

  it("picks the latest published_at, then the slot", () => {
    expect(
      publishedStamp(
        item({
          id: "a",
          publishStatus: "published",
          scheduledFor: "2026-11-17T09:00:00+03:00",
          publications: [
            { platform: "instagram", status: "published", publishedAt: "2026-11-17T09:05:00+03:00" },
            { platform: "tiktok", status: "published", publishedAt: "2026-11-18T11:00:00+03:00" },
          ],
        }),
      ),
    ).toBe("2026-11-18T11:00:00+03:00");
    expect(publishedStamp(item({ id: "b", publishStatus: "published", scheduledFor: "2026-11-16T13:00:00+03:00" }))).toBe(
      "2026-11-16T13:00:00+03:00",
    );
  });
});

describe("splitLibraryItems", () => {
  it("moves published reels to the archive and keeps the rest in ready", () => {
    const { ready, archive } = splitLibraryItems([
      item({ id: "open" }),
      item({ id: "out", publishStatus: "published" }),
      item({
        id: "ig",
        publishStatus: "failed",
        publications: [{ platform: "instagram", status: "published" }],
      }),
      item({ id: "wait", publishStatus: "scheduled" }),
    ]);
    expect(ready.map((it) => it.id)).toEqual(["open", "wait"]);
    expect(archive.map((it) => it.id)).toEqual(["out", "ig"]);
  });
});

describe("splitRecentAndOlder", () => {
  const now = new Date("2026-11-18T21:00:00+03:00");

  it("keeps today and yesterday in recent, older days in the collapsed group", () => {
    const { recent, older } = splitRecentAndOlder(
      [
        item({ id: "today", createdAt: "2026-11-18T08:00:00+03:00" }),
        item({ id: "yesterday", createdAt: "2026-11-17T23:50:00+03:00" }),
        item({ id: "old", createdAt: "2026-11-16T23:59:00+03:00" }),
        item({ id: "older", createdAt: "2026-11-01T10:00:00+03:00" }),
      ],
      now,
    );
    expect(recent.map((it) => it.id)).toEqual(["today", "yesterday"]);
    expect(older.map((it) => it.id)).toEqual(["old", "older"]);
  });

  it("uses createdAt, not the future calendar slot, and treats a missing date as recent", () => {
    const { recent, older } = splitRecentAndOlder(
      [
        item({
          id: "made-today",
          createdAt: "2026-11-18T10:00:00+03:00",
          scheduledFor: "2026-11-25T09:00:00+03:00",
        }),
        item({ id: "no-date", createdAt: "", scheduledFor: "" }),
      ],
      now,
    );
    expect(recent.map((it) => it.id)).toEqual(["made-today", "no-date"]);
    expect(older).toEqual([]);
  });
});

describe("older pagination", () => {
  it("pages by five and clamps the page number", () => {
    const ids = Array.from({ length: 17 }, (_, i) => `r${i + 1}`);
    expect(olderPageCount(17)).toBe(4);
    expect(sliceOlderPage(ids, 1)).toEqual(["r1", "r2", "r3", "r4", "r5"]);
    expect(sliceOlderPage(ids, 4)).toEqual(["r16", "r17"]);
    expect(sliceOlderPage(ids, 0)).toEqual(["r1", "r2", "r3", "r4", "r5"]);
    expect(sliceOlderPage(ids, 99)).toEqual(["r16", "r17"]);
    expect(olderPageCount(0)).toBe(0);
    expect(sliceOlderPage([], 1)).toEqual([]);
  });
});

describe("sortArchiveItems", () => {
  it("orders archive cards by the latest publish time", () => {
    const list = sortArchiveItems([
      item({ id: "old", publishStatus: "published", scheduledFor: "2026-11-10T09:00:00+03:00" }),
      item({
        id: "new",
        publishStatus: "published",
        publications: [{ platform: "instagram", status: "published", publishedAt: "2026-11-18T12:00:00+03:00" }],
      }),
    ]);
    expect(list.map((it) => it.id)).toEqual(["new", "old"]);
  });
});
