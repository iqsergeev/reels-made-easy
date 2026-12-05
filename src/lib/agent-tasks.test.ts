import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  groupAgentsByProduct,
  splitKinds,
  countTasks,
  formatMsk,
  groupTasks,
  latestUpdate,
  prLabel,
  taskFromRow,
  tasksFromRows,
} from "@/lib/agent-tasks";

const row = (over: Record<string, unknown> = {}) => ({
  key: "demo",
  title: "Демо",
  status: "in_progress",
  progress: 40,
  current_step: "шаг",
  remaining: "остаток",
  next_steps: ["a", "b"],
  owner_action: null,
  version: null,
  pr_url: null,
  sort: 10,
  updated_at: "2026-12-05T10:00:00Z",
  ...over,
});

describe("agent tasks helpers", () => {
  it("normalises a row and clamps progress", () => {
    const t = taskFromRow(row({ progress: 140 }))!;
    expect(t.progress).toBe(100);
    expect(t.nextSteps).toEqual(["a", "b"]);
    expect(t.ownerAction).toBe("");
    expect(taskFromRow(row({ progress: -5 }))!.progress).toBe(0);
  });

  it("drops broken rows, bad statuses and non-https links", () => {
    expect(taskFromRow(row({ status: "weird" }))).toBeNull();
    expect(taskFromRow(row({ key: "" }))).toBeNull();
    expect(taskFromRow(null)).toBeNull();
    expect(taskFromRow(row({ pr_url: "javascript:alert(1)" }))!.prUrl).toBe("");
    expect(taskFromRow(row({ next_steps: "oops" }))!.nextSteps).toEqual([]);
    expect(tasksFromRows("nope")).toEqual([]);
  });

  it("groups by status, sorts by sort then title, counts", () => {
    const tasks = tasksFromRows([
      row({ key: "b", title: "Б", sort: 20 }),
      row({ key: "a", title: "А", sort: 20 }),
      row({ key: "c", title: "В", sort: 5 }),
      row({ key: "d", status: "done", title: "Г" }),
      row({ key: "w", status: "waiting_owner" }),
    ]);
    const g = groupTasks(tasks);
    expect(g.in_progress.map((t) => t.key)).toEqual(["c", "a", "b"]);
    expect(countTasks(tasks)).toEqual({ in_progress: 3, remaining: 0, queued: 0, waiting_owner: 1, done: 1 });
  });

  it("finds the latest update and formats Moscow time", () => {
    const tasks = tasksFromRows([row({ key: "a" }), row({ key: "b", updated_at: "2026-12-05T21:30:00Z" })]);
    expect(latestUpdate(tasks)).toBe("2026-12-05T21:30:00Z");
    expect(latestUpdate([])).toBeNull();
    expect(formatMsk("2026-12-05T21:30:00Z")).toContain("6 дек.");
    expect(formatMsk("2026-12-05T21:30:00Z")).toMatch(/00:30 мск$/);
    expect(formatMsk(null)).toBe("-");
  });

  it("labels pull request links", () => {
    expect(prLabel("https://github.com/iqsergeev/reels-made-easy/pull/284")).toBe("PR #284");
    expect(prLabel("https://example.com/x")).toBe("PR");
  });
});

describe("migration 0058", () => {
  const sql = readFileSync("drizzle/migrations/0058_agent_tasks.sql", "utf8");
  it("is admin-only and idempotent", () => {
    expect(sql).toMatch(/ENABLE ROW LEVEL SECURITY/);
    expect(sql).toMatch(/REVOKE ALL ON public\.agent_tasks FROM PUBLIC, anon, authenticated/);
    expect(sql).toMatch(/GRANT SELECT ON public\.agent_tasks TO authenticated/);
    expect(sql).not.toMatch(/GRANT (INSERT|UPDATE|DELETE|ALL)[^;]*TO authenticated/);
    expect(sql).toMatch(/USING \(EXISTS \([\s\S]*user_features[\s\S]*is_admin/);
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS/);
    expect(sql).toMatch(/DROP POLICY IF EXISTS/);
  });
});

describe("agents", () => {
  it("reads kind, product, role and tester flag; old rows stay tasks", () => {
    const t = taskFromRow(row())!;
    expect(t.kind).toBe("task");
    expect(t.isTester).toBe(false);
    const a = taskFromRow(row({ key: "agent-p1-tester", kind: "agent", product: "xReels", role: "Тестирование", is_tester: true }))!;
    expect(a).toMatchObject({ kind: "agent", product: "xReels", role: "Тестирование", isTester: true });
    const { tasks, agents } = splitKinds([t, a]);
    expect(tasks.map((x) => x.key)).toEqual(["demo"]);
    expect(agents.map((x) => x.key)).toEqual(["agent-p1-tester"]);
  });

  it("groups agents by product in sort order, tester last in its group", () => {
    const mk = (key: string, product: string, sort: number, tester = false) =>
      taskFromRow(row({ key, kind: "agent", product, sort, is_tester: tester }))!;
    const groups = groupAgentsByProduct([
      mk("p2a", "Продукт 2", 201),
      mk("p1t", "xReels", 100, true),
      mk("p1a", "xReels", 105),
      mk("coord", "", 1),
    ]);
    expect(groups.map((g) => g.product)).toEqual(["", "xReels", "Продукт 2"]);
    expect(groups[1]!.agents.map((a) => a.key)).toEqual(["p1a", "p1t"]);
  });
});
