import { describe, expect, it } from "vitest";
import { buildGenerationHistory, moscowMonthStart, summarizeMonth } from "@/lib/generation-history";

const L = (id: number, delta: number, reason: string, created_at: string) => ({
  id,
  delta,
  reason,
  created_at,
});

describe("generation history", () => {
  it("maps debits to readable operations, newest first", () => {
    const items = buildGenerationHistory(
      [
        L(1, -1, "oki_chat", "2026-12-20T10:00:00Z"),
        L(2, -360, "content:happywan:1", "2026-12-21T10:00:00Z"),
        L(3, -10, "carousel", "2026-12-22T10:00:00Z"),
      ],
      [
        {
          id: "g1",
          kind: "video",
          model: "happywan",
          status: "ready",
          created_at: "2026-12-21T10:00:01Z",
        },
      ],
    );
    expect(items.map((i) => i.op)).toEqual(["carousel", "video", "oki"]);
    expect(items[1]).toMatchObject({ model: "happywan", status: "done", credits: -360 });
  });

  it("shows a fully refunded generation as failed and not charged", () => {
    const items = buildGenerationHistory(
      [
        L(1, -20, "content:gpt-image-2:1", "2026-12-25T10:34:49Z"),
        L(2, 20, "content_start_refund:gpt-image-2", "2026-12-25T10:34:50Z"),
        L(3, -48, "content:muse-video-2:1", "2026-12-23T00:50:01Z"),
        L(4, 48, "content_refund:b4d1df8b-06bb-45f5-8b25-68df46aef8d2", "2026-12-23T00:52:41Z"),
      ],
      [],
    );
    expect(items).toHaveLength(2);
    for (const i of items) expect(i).toMatchObject({ status: "failed", credits: null });
  });

  it("adds failed generated rows that have no ledger entry", () => {
    const items = buildGenerationHistory(
      [],
      [
        {
          id: "f1",
          kind: "video",
          model: "muse-video-2",
          status: "failed",
          created_at: "2026-12-22T09:14:28Z",
        },
      ],
    );
    expect(items).toEqual([
      expect.objectContaining({ status: "failed", credits: null, op: "video" }),
    ]);
  });

  it("keeps a partial refund as a separate refund row", () => {
    const items = buildGenerationHistory(
      [
        L(1, -20, "content:nano-banana-2:2", "2026-12-23T20:51:10Z"),
        L(2, 10, "content_refund:e537694e-dcf7-42d6-ad2b-1c35fdb9e521", "2026-12-23T20:51:36Z"),
      ],
      [],
    );
    expect(items.map((i) => [i.status, i.credits])).toEqual([
      ["refund", 10],
      ["done", -20],
    ]);
  });

  it("summarizes the current Moscow month", () => {
    const now = new Date("2026-12-25T12:00:00Z");
    expect(moscowMonthStart(now).toISOString()).toBe("2026-11-30T21:00:00.000Z");
    const items = buildGenerationHistory(
      [
        L(1, -5, "oki_chat", "2026-11-20T10:00:00Z"),
        L(2, -5, "oki_chat", "2026-12-20T10:00:00Z"),
        L(3, -20, "content:gpt-image-2:1", "2026-12-21T10:34:49Z"),
        L(4, 20, "content_start_refund:gpt-image-2", "2026-12-21T10:34:50Z"),
      ],
      [],
    );
    const m = summarizeMonth(items, now);
    expect(m.operations).toBe(2);
    expect(m.failed).toBe(1);
    expect(m.spent).toBe(5);
  });
});
