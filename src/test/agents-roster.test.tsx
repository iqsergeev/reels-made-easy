import { readFileSync } from "node:fs";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Фейковая база: agent_tasks отдаёт 2 задачи и всех агентов из сида миграции 0059.
const SQL = readFileSync("drizzle/migrations/0059_agent_roster.sql", "utf8");
const SEED = [...SQL.matchAll(/\('(agent-[a-z0-9-]+)', 'agent', '([^']+)', (NULL|'[^']+'), '([^']+)', (true|false), '([a-z_]+)', (\d+), '([^']+)', (\d+)\)/g)].map(
  (m) => ({
    key: m[1],
    kind: "agent",
    title: m[2],
    product: m[3] === "NULL" ? null : m[3]!.slice(1, -1),
    role: m[4],
    is_tester: m[5] === "true",
    status: m[6],
    progress: Number(m[7]),
    current_step: m[8],
    sort: Number(m[9]),
    next_steps: [],
    updated_at: "2026-12-05T08:00:00Z",
  }),
);
const TASKS = [
  { key: "t-one", kind: "task", title: "Задача в работе", status: "in_progress", progress: 40, next_steps: [], sort: 10, updated_at: "2026-12-05T08:00:00Z" },
  { key: "t-two", kind: "task", title: "Готовая задача", status: "done", progress: 100, next_steps: [], sort: 10, updated_at: "2026-12-05T07:00:00Z" },
];

vi.mock("@/integrations/supabase/client", () => {
  const channel = {
    on: () => channel,
    subscribe: () => channel,
    send: () => Promise.resolve("ok"),
  };
  return {
    supabase: {
      from: () => ({ select: () => ({ order: () => Promise.resolve({ data: [...TASKS, ...SEED], error: null }) }) }),
      channel: () => channel,
      removeChannel: () => Promise.resolve("ok"),
      auth: { getSession: () => Promise.resolve({ data: { session: { user: { id: "u1" } } } }) },
    },
  };
});

import { AgentDashboard } from "@/components/cabinet/AgentDashboard";
import { __resetJarvisForTests, emitJarvis } from "@/lib/jarvis-signal";

beforeEach(() => {
  window.localStorage.clear();
});
afterEach(() => {
  cleanup();
  __resetJarvisForTests();
});

describe("migration 0059 roster", () => {
  it("seeds 26 agents: 5 products × (4 workers + 1 tester) + coordinator", () => {
    expect(SEED).toHaveLength(26);
    const keys = new Set(SEED.map((a) => a.key));
    expect(keys.size).toBe(26);
    for (const k of keys) expect(k).toMatch(/^[a-z0-9][a-z0-9-]{1,60}$/);
    expect(SEED.filter((a) => a.is_tester)).toHaveLength(5);
    const products = new Set(SEED.map((a) => a.product).filter(Boolean));
    expect([...products]).toEqual(["xReels", "Продукт 2", "Продукт 3", "Продукт 4", "Продукт 5"]);
    for (const p of products) expect(SEED.filter((a) => a.product === p)).toHaveLength(5);
    expect(SEED.filter((a) => !a.product).map((a) => a.key)).toEqual(["agent-coordinator"]);
    expect(SQL).toMatch(/ON CONFLICT \(key\) DO NOTHING/);
    expect(SQL).not.toMatch(/—/);
  });
});

describe("AgentDashboard «Работа агентов»", () => {
  it("shows the renamed title, 26 agent cards grouped by product and keeps tasks on their tab", async () => {
    render(<AgentDashboard />);
    expect(await screen.findByText("Работа агентов")).toBeTruthy();
    await screen.findByTestId("agent-agents");
    expect(screen.getAllByTestId(/^agent-card-agent/)).toHaveLength(26);
    expect(screen.getByTestId("agent-agents-summary").textContent).toContain("26 агентов · 5 продуктов");
    expect(document.querySelectorAll('[data-tester="1"]')).toHaveLength(5);
    expect(screen.getByTestId("agent-product-xReels")).toBeTruthy();
    expect(screen.getByTestId("agent-product-team")).toBeTruthy();
    // Задачи не попали в агентов и наоборот.
    expect(screen.queryByTestId("agent-task-t-one")).toBeNull();
    fireEvent.click(screen.getByTestId("agent-tab-tasks"));
    expect(screen.getByTestId("agent-task-t-one")).toBeTruthy();
    expect(screen.getByTestId("agent-count-in_progress").textContent).toContain("1");
    expect(screen.getByTestId("agent-count-done").textContent).toContain("1");
    expect(screen.queryByTestId("agent-agents")).toBeNull();
    expect(window.localStorage.getItem("xreels-agent-dash-tab")).toBe("tasks");
  });

  it("Jarvis reacts to a voice signal from the chat", async () => {
    render(<AgentDashboard />);
    await screen.findByTestId("jarvis-panel");
    expect(screen.getByTestId("jarvis-status").textContent).toBe("Агенты на связи");
    act(() => {
      emitJarvis({ phase: "listening", level: 0.6, text: "собери ролики", source: "chat" }, { force: true });
    });
    expect(screen.getByTestId("jarvis-panel").getAttribute("data-phase")).toBe("listening");
    expect(screen.getByTestId("jarvis-status").textContent).toBe("Слушаю…");
    expect(screen.getByText("«собери ролики»")).toBeTruthy();
    expect(screen.getByTestId("agent-card-agent-p1-backings").className).toContain("jarvis-card-listen");
    act(() => {
      emitJarvis({ phase: "processing", source: "chat" }, { force: true });
    });
    expect(screen.getByTestId("jarvis-status").textContent).toBe("Обрабатываю…");
    expect(screen.getByTestId("agent-card-agent-p1-backings").className).toContain("jarvis-card-sweep");
  });

  it("has the demo, mic and fullscreen controls", async () => {
    render(<AgentDashboard />);
    await screen.findByTestId("jarvis-panel");
    expect(screen.getByTestId("jarvis-demo").textContent).toBe("Демо Jarvis");
    expect(screen.getByTestId("jarvis-mic").textContent).toBe("Микрофон здесь");
    fireEvent.click(screen.getByTestId("jarvis-full"));
    expect(screen.getByTestId("jarvis-panel").className).toContain("fixed");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByTestId("jarvis-panel").className).not.toContain("fixed");
  });
});
