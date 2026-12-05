import { describe, expect, it } from "vitest";
import { filterApprovedOutputIds, isApprovedOutput, loadOutputApproval } from "@/lib/reel-approval";
import { calendarEditBlock } from "@/lib/calendar-caption";
import { planStatus, matchesLibraryFilter } from "@/lib/mediaplan";
import { readFileSync } from "node:fs";

type Row = { id: string; approved_at: string | null; scheduled_for: string | null };

function fakeDb(rows: Row[], error: { code?: string; message?: string } | null = null) {
  return {
    from: () => ({
      select: () => ({
        in: (_col: string, ids: string[]) =>
          Promise.resolve(error ? { data: null, error } : { data: rows.filter((r) => ids.includes(r.id)), error: null }),
        limit: () => Promise.resolve({ data: [], error }),
      }),
    }),
  } as never;
}

describe("подтверждение роликов (0061)", () => {
  it("подтверждён - есть approved_at или слот (поставлен до 0061)", () => {
    expect(isApprovedOutput({ approved_at: "2026-12-05T10:00:00Z", scheduled_for: null })).toBe(true);
    expect(isApprovedOutput({ approved_at: null, scheduled_for: "2026-12-06T10:00:00Z" })).toBe(true);
    expect(isApprovedOutput({ approved_at: null, scheduled_for: null })).toBe(false);
  });

  it("автопилот публикации берёт только подтверждённые; до миграции - все", async () => {
    const rows: Row[] = [
      { id: "a", approved_at: "2026-12-05T10:00:00Z", scheduled_for: null },
      { id: "b", approved_at: null, scheduled_for: null },
      { id: "c", approved_at: null, scheduled_for: "2026-12-06T10:00:00Z" },
    ];
    expect(await filterApprovedOutputIds(fakeDb(rows), ["a", "b", "c"])).toEqual(["a", "c"]);
    const missing = fakeDb([], { code: "42703", message: "column approved_at does not exist" });
    expect(await filterApprovedOutputIds(missing, ["a", "b"])).toEqual(["a", "b"]);
    const broken = fakeDb([], { code: "XX000", message: "boom" });
    expect(await filterApprovedOutputIds(broken, ["a"])).toEqual([]);
  });

  it("loadOutputApproval: без колонки - persistable false", async () => {
    const ok = await loadOutputApproval(fakeDb([{ id: "a", approved_at: null, scheduled_for: null }]), ["a"]);
    expect(ok.persistable).toBe(true);
    expect(ok.approvedAt.get("a")).toBeNull();
    const missing = await loadOutputApproval(fakeDb([], { code: "42703" }), ["a"]);
    expect(missing.persistable).toBe(false);
  });

  it("описание ролика без слота можно править; «Ещё не в плане» в библиотеке", () => {
    expect(calendarEditBlock({ scheduledFor: "", publishStatus: "none" })).toBeNull();
    expect(calendarEditBlock({ scheduledFor: "", publishStatus: "scheduled" })).toBe("scheduled");
    const unplanned = { scheduledFor: "", publishStatus: "none", kind: "regular" as const };
    expect(planStatus(unplanned, Date.now())).toBe("unplanned");
    expect(matchesLibraryFilter(unplanned, "unplanned", Date.now())).toBe(true);
    expect(matchesLibraryFilter(unplanned, "planned", Date.now())).toBe(false);
  });

  it("миграция: текущие ролики подтверждены, у кого автопилот - автоподтверждение, триггер на вставку", () => {
    const sql = readFileSync("drizzle/migrations/0061_reel_approval.sql", "utf8");
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS approved_at/);
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS auto_approve boolean NOT NULL DEFAULT false/);
    expect(sql).toMatch(/SET approved_at = coalesce\(created_at, now\(\)\) WHERE approved_at IS NULL/);
    expect(sql).toMatch(/SET auto_approve = true WHERE gallery_autopilot = true/);
    expect(sql).toMatch(/BEFORE INSERT ON public\.reel_batch_outputs/);
    expect(sql).toMatch(/<> 'standard'/);
  });
});
