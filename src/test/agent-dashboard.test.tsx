// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rows = vi.hoisted(() => ({ current: [] as unknown[] }));
const removed = vi.hoisted(() => ({ n: 0 }));

vi.mock("@/integrations/supabase/client", () => {
  const query = {
    select: () => query,
    order: () => Promise.resolve({ data: rows.current, error: null }),
  };
  const channel = { on: () => channel, subscribe: () => channel };
  return {
    supabase: {
      from: () => query,
      channel: () => channel,
      removeChannel: () => {
        removed.n += 1;
      },
    },
  };
});

import { AgentDashboard } from "@/components/cabinet/AgentDashboard";

const row = (over: Record<string, unknown>) => ({
  key: "x",
  title: "Задача",
  status: "queued",
  progress: 0,
  current_step: null,
  remaining: null,
  next_steps: [],
  owner_action: null,
  version: null,
  pr_url: null,
  sort: 10,
  updated_at: "2026-12-05T10:00:00Z",
  ...over,
});

beforeEach(() => {
  rows.current = [
    row({ key: "a", title: "Идёт", status: "in_progress", progress: 25, current_step: "делаю", remaining: "ещё", next_steps: ["потом"] }),
    row({ key: "b", title: "Ждёт", status: "waiting_owner", owner_action: "Сделай X" }),
    row({ key: "c", title: "Готово", status: "done", version: "1.169", pr_url: "https://github.com/iqsergeev/reels-made-easy/pull/284" }),
    row({ key: "d", title: "Дальше", status: "queued" }),
  ];
});
afterEach(cleanup);

describe("AgentDashboard", () => {
  it("shows counters, progress, owner action and PR link", async () => {
    render(<AgentDashboard />);
    await waitFor(() => expect(screen.getByTestId("agent-count-done").textContent).toContain("1"));
    expect(screen.getByTestId("agent-count-in_progress").textContent).toContain("1");
    expect(screen.getByTestId("agent-count-waiting_owner").textContent).toContain("1");
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("25");
    expect(screen.getByText("Сделай X")).toBeTruthy();
    expect(screen.getByText("1.169")).toBeTruthy();
    expect(screen.getByRole("link", { name: /PR #284/ }).getAttribute("href")).toContain("/pull/284");
    expect(screen.getByTestId("agent-updated").textContent).toMatch(/мск/);
  });

  it("shows empty states for a non-admin (empty answer)", async () => {
    rows.current = [];
    render(<AgentDashboard />);
    await waitFor(() => expect(screen.getByText("Сейчас ничего не делается.")).toBeTruthy());
    expect(screen.getByText("Очередь пуста.")).toBeTruthy();
  });
});
