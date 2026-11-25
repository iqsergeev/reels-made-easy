import { describe, expect, it } from "vitest";
import { CHAT_HISTORY_AT, CHAT_PAYWALL_AT, CHAT_VIDEOS_AT, orderChatTimeline } from "@/lib/chat-timeline";
import { jobCreatedAt, newChatJob } from "@/lib/chat-jobs";

describe("orderChatTimeline", () => {
  it("keeps a later user turn after the ready video card", () => {
    const ordered = orderChatTimeline([
      { id: "history", kind: "history", at: CHAT_HISTORY_AT },
      { id: "paywall", kind: "paywall", at: CHAT_PAYWALL_AT },
      { id: "turn-new", kind: "turn", at: 1_700_000_000_200 },
      { id: "videos", kind: "videos", at: CHAT_VIDEOS_AT },
    ]);
    expect(ordered.map((item) => item.id)).toEqual(["history", "videos", "turn-new", "paywall"]);
  });

  it("appends an optimistic turn at the end of existing turns, still under the video", () => {
    const ordered = orderChatTimeline([
      { id: "history", kind: "history", at: CHAT_HISTORY_AT },
      { id: "videos", kind: "videos", at: CHAT_VIDEOS_AT },
      { id: "turn-1", kind: "turn", at: 100 },
      { id: "turn-2", kind: "turn", at: 200 },
    ]);
    expect(ordered.map((item) => item.id)).toEqual(["history", "videos", "turn-1", "turn-2"]);
  });

  it("places a new video job after earlier turns, not at the start of the thread", () => {
    const ordered = orderChatTimeline([
      { id: "history", kind: "history", at: CHAT_HISTORY_AT },
      { id: "turn-1", kind: "turn", at: 100 },
      { id: "job-new", kind: "job", at: 300 },
      { id: "turn-2", kind: "turn", at: 200 },
    ]);
    expect(ordered.map((item) => item.id)).toEqual(["history", "turn-1", "turn-2", "job-new"]);
  });
});

describe("jobCreatedAt", () => {
  it("uses createdAt, then the key prefix", () => {
    expect(jobCreatedAt({ key: "1700000000500-abc", createdAt: 42 })).toBe(42);
    expect(jobCreatedAt({ key: "1700000000500-abc" })).toBe(1700000000500);
    const job = newChatJob({ text: "h", caption: "" }, 99);
    expect(job.createdAt).toBe(99);
    expect(jobCreatedAt(job)).toBe(99);
  });
});
