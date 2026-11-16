import { describe, expect, it } from "vitest";
import {
  hookTextAnchor,
  layersForSegment,
  normalizeInsertSegment,
  pickInsertSegment,
  startSegment,
} from "./reach-segment.mjs";
import { segmentFromClaim } from "./reach-pipeline.mjs";

const scenes = [3.1, 6.4, 9.8, 14.2];

describe("start or middle: per-reel decision", () => {
  it("defaults to the start with the PR #38 cut when there are no signals", () => {
    expect(pickInsertSegment({ scenes, duration: 30 })).toEqual({ position: "start", start_sec: 0, end_sec: 3.1, reason: "default" });
    expect(startSegment(scenes, 30).end_sec).toBe(3.1);
  });

  it("keeps the start when the hook text is on the very first frame", () => {
    const layers = [{ content: "Хук", start_sec: 0, end_sec: 3 }];
    expect(pickInsertSegment({ scenes, duration: 30, layers }).position).toBe("start");
  });

  it("picks the middle shot where the hook text appears on a scene cut", () => {
    const layers = [{ content: "А вот и главное", start_sec: 6.5, end_sec: 9.8 }];
    expect(pickInsertSegment({ scenes, duration: 30, layers })).toEqual({
      position: "middle", start_sec: 6.4, end_sec: 9.8, reason: "hook_text",
    });
  });

  it("stays at the start when late text sits inside the opening shot (no cut near it)", () => {
    const layers = [{ content: "Подпись", start_sec: 1.8 }];
    expect(pickInsertSegment({ scenes, duration: 30, layers })).toMatchObject({ position: "start", reason: "anchor_in_opening" });
  });

  it("ignores anchors in the ending of the reel", () => {
    const layers = [{ content: "Финал", start_sec: 20 }];
    expect(pickInsertSegment({ scenes: [...scenes, 21], duration: 30, layers }).position).toBe("start");
  });

  it("uses the person-in-frame time for person hooks", () => {
    const segment = pickInsertSegment({ scenes, duration: 30, hookType: "person", personStartSec: 3.2 });
    expect(segment).toEqual({ position: "middle", start_sec: 3.1, end_sec: 6.4, reason: "person" });
    expect(pickInsertSegment({ scenes, duration: 30, hookType: "other", personStartSec: 3.2 }).position).toBe("start");
  });

  it("falls back to a fixed length and keeps a tail when there is no next cut", () => {
    const segment = pickInsertSegment({ scenes: [2], duration: 4.2, layers: [{ content: "x", start_sec: 2 }] });
    expect(segment.position).toBe("middle");
    expect(segment.start_sec).toBe(2);
    expect(segment.end_sec).toBeCloseTo(3.7, 3);
  });

  it("honours a manual segment from the template and refuses middle without head support", () => {
    const manual = { position: "middle", start_sec: 5, end_sec: 8 };
    expect(pickInsertSegment({ scenes, duration: 30, manual })).toEqual({ position: "middle", start_sec: 5, end_sec: 8, reason: "manual" });
    const layers = [{ content: "А вот и главное", start_sec: 6.5 }];
    expect(pickInsertSegment({ scenes, duration: 30, layers, allowMiddle: false })).toMatchObject({ position: "start", reason: "middle_unsupported" });
    expect(pickInsertSegment({ scenes, duration: 30, manual, allowMiddle: false }).position).toBe("start");
  });

  it("normalizes stored segments and treats missing or broken fields as absent", () => {
    expect(normalizeInsertSegment(null)).toBeNull();
    expect(normalizeInsertSegment({ insert_position: null, insert_end_sec: 3 })).toBeNull();
    expect(normalizeInsertSegment({ insert_position: "middle", insert_start_sec: 4, insert_end_sec: 3 })).toBeNull();
    expect(normalizeInsertSegment({ insert_position: "start", insert_start_sec: 9, insert_end_sec: "3.1" })).toEqual({ position: "start", start_sec: 0, end_sec: 3.1 });
    expect(hookTextAnchor([{ content: "t", region: "tail", start_sec: 1 }])).toBeNull();
  });
});

describe("layers over the replaced piece", () => {
  it("keeps start layers as they are", () => {
    const layers = [{ content: "a", start_sec: 0, end_sec: 3 }];
    expect(layersForSegment(layers, { position: "start", start_sec: 0, end_sec: 3 })).toBe(layers);
  });

  it("shifts middle layers to the piece timeline and drops ones outside it", () => {
    const layers = [
      { content: "до", start_sec: 0, end_sec: 2 },
      { content: "над куском", start_sec: 6.5, end_sec: 12 },
      { content: "без времени" },
      { content: "хвост", start_sec: 7, region: "tail" },
    ];
    const result = layersForSegment(layers, { position: "middle", start_sec: 6.4, end_sec: 9.8 });
    expect(result.map((layer) => layer.content)).toEqual(["над куском", "без времени"]);
    expect(result[0]).toMatchObject({ start_sec: 0.1, end_sec: 3.4 });
    expect(result[1]).toMatchObject({ start_sec: 0, end_sec: null });
  });
});

describe("segment from a render claim (backward compatible)", () => {
  it("treats a claim without insert fields as the start", () => {
    expect(segmentFromClaim({ cut_point_sec: 3.1 }, { hasHead: false })).toEqual({ position: "start", start_sec: 0, end_sec: null });
  });

  it("uses the middle only when the head clip is available", () => {
    const reach = { insert_position: "middle", insert_start_sec: 6.4, insert_end_sec: 9.8 };
    expect(segmentFromClaim(reach, { hasHead: true })).toEqual({ position: "middle", start_sec: 6.4, end_sec: 9.8 });
    expect(segmentFromClaim(reach, { hasHead: false }).position).toBe("start");
  });
});
