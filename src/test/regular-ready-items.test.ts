import { describe, expect, it } from "vitest";
import { regularReadyItems, outputAsCalendarItem } from "@/lib/regular-ready-items";
import type { CabinetCalendarItem, CabinetOutput } from "@/lib/cabinet.functions";

function output(partial: Partial<CabinetOutput> & Pick<CabinetOutput, "id">): CabinetOutput {
  return {
    sequence: 1,
    hook: "Хук",
    caption: "Подпись",
    url: `https://x/${partial.id}.mp4`,
    downloadUrl: `https://x/${partial.id}.dl.mp4`,
    publishStatus: "none",
    scheduledFor: null,
    kind: "regular",
    ...partial,
  };
}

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

describe("regularReadyItems", () => {
  it("keeps regular calendar reels with a video and skips other kinds", () => {
    const list = regularReadyItems(
      [item({ id: "a" }), item({ id: "b", kind: "reach" }), item({ id: "c", url: "" })],
      [],
    );
    expect(list.map((it) => it.id)).toEqual(["a"]);
  });

  it("adds unscheduled outputs that are not already in the calendar, unscheduled first then newer slots", () => {
    const list = regularReadyItems(
      [item({ id: "old", scheduledFor: "2026-11-01T09:00:00+03:00" }), item({ id: "new", scheduledFor: "2026-11-20T09:00:00+03:00" })],
      [output({ id: "loose" }), output({ id: "old" }), output({ id: "reach", kind: "reach" })],
      "batch-1",
    );
    expect(list.map((it) => it.id)).toEqual(["loose", "new", "old"]);
    expect(list[0]?.batchId).toBe("batch-1");
  });

  it("maps an output to a calendar item", () => {
    const mapped = outputAsCalendarItem(output({ id: "x", posterUrl: "https://x/p.jpg" }), "b");
    expect(mapped).toMatchObject({ id: "x", batchId: "b", kind: "regular", posterUrl: "https://x/p.jpg", scheduledFor: "" });
  });
});
