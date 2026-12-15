import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/lib/oki-agent.functions", () => ({ getOkiAgent: vi.fn(), okiAgentAct: vi.fn() }));
vi.mock("@tanstack/react-start", async (orig) => ({
  ...(await orig<object>()),
  useServerFn: (fn: unknown) => fn,
}));

import { OkiAgentFeed, useOkiAgent } from "@/components/cabinet/OkiAgent";
import { buildPending, emptySession, type AgentSession } from "@/lib/oki-agent";
import type { OkiAgentInput, OkiAgentResult } from "@/lib/oki-agent.functions";

afterEach(cleanup);

function sessionWithCard(): AgentSession {
  const s = emptySession(1, "2026-12-15");
  s.step = "generate";
  const pending = buildPending(
    "p1",
    "reels",
    { count: 2 },
    { balance: 2500, allowance: 2500, admin: false },
  );
  s.pending = pending;
  s.messages = [
    { id: "u1", at: 1, role: "user", text: "Оки, настрой всё" },
    { id: "o1", at: 2, role: "oki", text: "Соберу два первых ролика на твоих подложках?", pending },
  ];
  return s;
}

function Harness({
  initial,
  act,
  onOpen,
}: {
  initial: AgentSession | null;
  act: (i: OkiAgentInput) => Promise<OkiAgentResult>;
  onOpen?: (s: string) => void;
}) {
  const agent = useOkiAgent({ initial, act });
  return (
    <div>
      <button type="button" data-testid="send" onClick={() => agent.submit("Оки, настрой всё")}>
        send
      </button>
      <OkiAgentFeed
        agent={agent}
        onOpenSection={(s) => onOpen?.(s)}
        renderBlock={(b) => <div data-testid="block">{b.kind}</div>}
      />
    </div>
  );
}

describe("OkiAgent: лента агентного режима", () => {
  it("карточка: цена, остаток, «Да, запускай» и «Изменить»; подтверждение уходит на сервер", async () => {
    const s = sessionWithCard();
    const act = vi.fn(async (_i: OkiAgentInput): Promise<OkiAgentResult> => ({
      ok: true,
      session: { ...s, pending: null },
    }));
    render(<Harness initial={{ ...s, messages: s.messages }} act={act} />);
    // Сессия была на экране до показа - без машинки, сразу целиком.
    expect(screen.getByTestId("oki-agent-price").textContent).toBe(
      "Стоит 100 кредитов · Осталось 2\u00a0500 из 2\u00a0500",
    );
    expect(screen.getByTestId("oki-agent-steps").textContent).toContain("Шаг 4 из 5");
    const yes = screen.getByTestId("oki-agent-confirm");
    expect(yes.textContent).toBe("Да, запускай");
    expect(screen.getByTestId("oki-agent-change").textContent).toBe("Изменить");
    fireEvent.click(yes);
    await waitFor(() =>
      expect(act).toHaveBeenCalledWith({ op: "confirm", id: "p1", token: s.pending!.token }),
    );
    expect(screen.getByTestId("oki-agent-question").textContent).toBe(
      "Сейчас будет генерация 2 видео с подложкой, будет стоить 100 кредитов. Делаем?",
    );
  });

  it("не хватает кредитов: вместо запуска - «Подписка»", () => {
    const s = sessionWithCard();
    const pending = buildPending(
      "p1",
      "reels",
      { count: 2 },
      { balance: 20, allowance: 2500, admin: false },
    );
    s.pending = pending;
    s.messages[1] = { ...s.messages[1]!, pending };
    const onOpen = vi.fn();
    render(<Harness initial={s} act={vi.fn()} onOpen={onOpen} />);
    expect(screen.queryByTestId("oki-agent-confirm")).toBeNull();
    expect(screen.getByTestId("oki-agent-not-enough")).toBeTruthy();
    fireEvent.click(screen.getByTestId("oki-agent-subscription"));
    expect(onOpen).toHaveBeenCalledWith("subscription");
  });

  it("без подписки - заглушка подписки, как в обычном чате", async () => {
    const act = vi.fn(async (): Promise<OkiAgentResult> => ({
      ok: false,
      error: "blocked",
      blocked: "subscription",
    }));
    render(<Harness initial={null} act={act} />);
    fireEvent.click(screen.getByTestId("send"));
    await waitFor(() => expect(screen.getByTestId("block").textContent).toBe("subscription"));
    expect(act).toHaveBeenCalledWith({ op: "start", text: "Оки, настрой всё" });
  });

  it("пауза: строка «Продолжить» и «Сбросить»", async () => {
    const s = { ...sessionWithCard(), status: "paused" as const };
    const act = vi.fn(async (): Promise<OkiAgentResult> => ({
      ok: true,
      session: { ...s, status: "active" },
    }));
    render(<Harness initial={s} act={act} />);
    expect(screen.getByTestId("oki-agent-paused").textContent).toContain("Настройка на паузе");
    fireEvent.click(screen.getByTestId("oki-agent-resume"));
    await waitFor(() => expect(act).toHaveBeenCalledWith({ op: "resume" }));
  });

  it("в текстах режима нет длинного тире, «тарифа» и сторонних названий", async () => {
    const mod = await import("@/components/cabinet/OkiAgent");
    const all = JSON.stringify(mod.AGENT_TEXT);
    expect(all).not.toMatch(/—|тариф|Grok|xAI|Zernio|Цех|продюсер/i);
  });
});
