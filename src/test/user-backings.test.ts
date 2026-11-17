import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  REACH_BACKINGS_MAX,
  isMissingRelation,
  isOwnBackingPath,
  sortSavedBackings,
} from "@/lib/reach-section";

const uid = "22222222-2222-4222-8222-222222222222";
const row = (path: string, created: string, used: string | null = null, type = "video/mp4") => ({
  object_path: path,
  file_name: path.split("/").pop()!,
  file_size: 10,
  content_type: type,
  created_at: created,
  last_used_at: used,
});

describe("«Твои подложки»", () => {
  it("accepts only own paths outside reach/ copies", () => {
    expect(isOwnBackingPath(uid, `${uid}/1-a.mp4`)).toBe(true);
    expect(isOwnBackingPath(uid, `${uid}/reach/x-a.mp4`)).toBe(false);
    expect(isOwnBackingPath(uid, `other/1-a.mp4`)).toBe(false);
    expect(isOwnBackingPath(uid, `${uid}/../other/a.mp4`)).toBe(false);
    expect(isOwnBackingPath(uid, `${uid}/`)).toBe(false);
    expect(isOwnBackingPath("", `/a.mp4`)).toBe(false);
  });

  it("puts the last used подложка first, then used, then fresh uploads", () => {
    const rows = [
      row(`${uid}/new.mp4`, "2026-11-10"),
      row(`${uid}/old-used.mp4`, "2026-10-01", "2026-11-05"),
      row(`${uid}/last.mp4`, "2026-10-02", "2026-11-09"),
      row(`${uid}/older.mp4`, "2026-09-01"),
      row(`${uid}/reach/copy.mp4`, "2026-11-11", "2026-11-11"),
      row(`${uid}/p.jpg`, "2026-11-12", null, "image/jpeg"),
      row(`other/x.mp4`, "2026-11-12", "2026-11-12"),
    ];
    expect(sortSavedBackings(rows, uid).map((r) => r.object_path)).toEqual([
      `${uid}/last.mp4`,
      `${uid}/old-used.mp4`,
      `${uid}/new.mp4`,
      `${uid}/older.mp4`,
    ]);
  });

  it("caps the list", () => {
    const rows = Array.from({ length: REACH_BACKINGS_MAX + 5 }, (_, i) =>
      row(`${uid}/${i}.mp4`, `2026-11-${String((i % 28) + 1).padStart(2, "0")}`),
    );
    expect(sortSavedBackings(rows, uid)).toHaveLength(REACH_BACKINGS_MAX);
  });

  it("recognises a missing table so the cabinet falls back to past batches", () => {
    expect(
      isMissingRelation({
        code: "PGRST205",
        message: "Could not find the table 'public.user_backings'",
      }),
    ).toBe(true);
    expect(isMissingRelation({ code: "42P01", message: "relation does not exist" })).toBe(true);
    expect(isMissingRelation({ code: "42501", message: "permission denied" })).toBe(false);
    expect(isMissingRelation(null)).toBe(false);
  });

  it("migration 0021 is owner-only under RLS, backfills, and is in the journal", () => {
    const sql = readFileSync("drizzle/migrations/0021_user_backings.sql", "utf8");
    expect(sql).toMatch(/ENABLE ROW LEVEL SECURITY/);
    for (const op of ["SELECT", "INSERT", "UPDATE", "DELETE"]) {
      expect(sql).toMatch(
        new RegExp(`FOR ${op} TO authenticated[\\s\\S]*?user_id = \\(SELECT auth\\.uid\\(\\)\\)`),
      );
    }
    expect(sql).toMatch(/GRANT UPDATE \(last_used_at\)/);
    expect(sql).toMatch(/INSERT INTO public\.user_backings[\s\S]*storage\.objects/);
    expect(sql).not.toMatch(/[\u2013\u2014]/);
    const journal = JSON.parse(readFileSync("drizzle/migrations/meta/_journal.json", "utf8")) as {
      entries: { idx: number; tag: string }[];
    };
    expect(journal.entries.find((e) => e.idx === 21)).toMatchObject({ idx: 21, tag: "0021_user_backings" });
  });
});
