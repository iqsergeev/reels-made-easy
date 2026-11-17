import { describe, expect, it } from "vitest";
import {
  REACH_AUTO_COUNT,
  REACH_MAX_PER_REQUEST,
  autoPickCount,
  manualHookLayers,
  ownTemplateSourcePath,
  pickAutoTemplates,
  reachAllowance,
  templateWatchPath,
  reachBackingCopyPath,
  reusableBackings,
  safeFileName,
  templateHookText,
  wrapHookLines,
} from "@/lib/reach-section";
import { DEMO_VIDEOS } from "@/lib/demo-limit";

const uid = "22222222-2222-4222-8222-222222222222";

describe("reach section rules", () => {
  it("joins hook layers in order, skips tail layers and replaces long dashes", () => {
    expect(
      templateHookText([
        { content: "вторая строка", region: "hook", start_sec: 0, z_index: 1 },
        { content: "Первая — строка", region: "hook", start_sec: 0, z_index: 0 },
        { content: "подпишись", region: "tail", start_sec: 3 },
      ]),
    ).toBe("Первая - строка вторая строка");
    expect(templateHookText(null)).toBe("");
  });

  it("auto pick prefers templates not used yet, then fresh ones", () => {
    const ids = pickAutoTemplates(
      [
        { id: "a", used: 2, createdAt: "2026-11-10T00:00:00Z" },
        { id: "b", used: 0, createdAt: "2026-11-01T00:00:00Z" },
        { id: "c", used: 0, createdAt: "2026-11-12T00:00:00Z" },
        { id: "d", used: 1, createdAt: "2026-11-15T00:00:00Z" },
      ],
      3,
    );
    expect(ids).toEqual(["c", "b", "d"]);
  });

  it("reach reels need a subscription (no demo); paid is capped per request", () => {
    expect(reachAllowance({ active: false, usedVideos: 0 })).toBe(0);
    expect(reachAllowance({ active: false, usedVideos: 2 })).toBe(0);
    expect(reachAllowance({ active: false, usedVideos: DEMO_VIDEOS })).toBe(0);
    expect(reachAllowance({ active: true, usedVideos: 99 })).toBe(REACH_MAX_PER_REQUEST);
    expect(autoPickCount(1, 10)).toBe(1);
    expect(autoPickCount(10, 2)).toBe(2);
    expect(autoPickCount(10, 10)).toBe(REACH_AUTO_COUNT);
  });

  it("wraps the manual hook layer for drawtext and keeps it on the hook", () => {
    expect(wrapHookLines("3 ошибки, из-за которых у вас нет клиентов", 20)).toBe("3 ошибки, из-за\nкоторых у вас нет\nклиентов");
    const [layer] = manualHookLayers("Как я — за месяц");
    expect(layer).toMatchObject({ content: "Как я - за месяц", region: "hook", align: "center", start_sec: 0 });
    expect(manualHookLayers("   ")).toEqual([]);
  });

  it("builds safe storage paths", () => {
    expect(safeFileName("Моё видео (1).MOV")).toMatch(/^[\w.-]+$/);
    expect(safeFileName("../../x.mp4")).not.toContain("..");
    expect(reachBackingCopyPath(uid, "abcd1234", "clip.mp4")).toBe(`${uid}/reach/abcd1234-clip.mp4`);
    expect(ownTemplateSourcePath(uid, "t1", "a.mov")).toBe(`${uid}/t1/source.mov`);
    expect(ownTemplateSourcePath(null, "t1", "a.mp4")).toBe("library/t1/source.mp4");
  });

  it("offers each own video once, newest first, without reach copies or photos", () => {
    const rows = [
      { object_path: `${uid}/1-a.mp4`, file_name: "a.mp4", file_size: 10, content_type: "video/mp4", created_at: "2026-11-01" },
      { object_path: `${uid}/reach/x-a.mp4`, file_name: "a.mp4", file_size: 10, content_type: "video/mp4", created_at: "2026-11-05" },
      { object_path: `${uid}/2-b.mov`, file_name: "b.mov", file_size: 20, content_type: "video/quicktime", created_at: "2026-11-03" },
      { object_path: `${uid}/3-p.jpg`, file_name: "p.jpg", file_size: 5, content_type: "image/jpeg", created_at: "2026-11-04" },
      { object_path: `${uid}/4-a.mp4`, file_name: "a.mp4", file_size: 10, content_type: "video/mp4", created_at: "2026-10-01" },
      { object_path: `other/5-c.mp4`, file_name: "c.mp4", file_size: 10, content_type: "video/mp4", created_at: "2026-11-06" },
    ];
    expect(reusableBackings(rows, uid).map((r) => r.object_path)).toEqual([`${uid}/2-b.mov`, `${uid}/1-a.mp4`]);
  });
});

describe("templateWatchPath", () => {
  it("prefers the source, falls back to the tail, stays inside the template folder", () => {
    expect(templateWatchPath("library/t1/", "library/t1/source.mp4", "library/t1/tail.mp4")).toBe("library/t1/source.mp4");
    expect(templateWatchPath("library/t1/", null, "library/t1/tail.mp4")).toBe("library/t1/tail.mp4");
    expect(templateWatchPath("library/t1/", "library/t2/source.mp4", "library/t1/../x/tail.mp4")).toBeNull();
    expect(templateWatchPath("library/t1/", null, null)).toBeNull();
  });
});
