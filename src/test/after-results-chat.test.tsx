import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const act = vi.fn();
const help = vi.fn();
const save = vi.fn();
const turns = vi.fn();
vi.mock("@/lib/onboarding-chat.functions", () => ({
  getOnboardingChat: vi.fn(),
  onboardingChatAct: (...a: unknown[]) => act(...a),
  saveChatHelpTurn: (...a: unknown[]) => save(...a),
  getChatHelpTurns: (...a: unknown[]) => turns(...a),
}));
vi.mock("@/lib/cabinet-help.functions", () => ({
  askCabinetHelp: (...a: unknown[]) => help(...a),
}));

import { OnboardingChat } from "@/components/cabinet/OnboardingChat";
import { LangProvider } from "@/lib/i18n";
import { ONB_START, applyOnboardingTier, onbReduce, type OnbState } from "@/lib/onboarding-chat";

afterEach(() => {
  cleanup();
  act.mockReset();
  help.mockReset();
  save.mockReset();
  turns.mockReset();
});

function resultsState(): OnbState {
  let s = applyOnboardingTier(ONB_START, true);
  s = onbReduce(s, { type: "answer", step: "who", text: "Психолог" });
  for (const step of ["what", "whom", "goal", "links", "combined"] as const) s = onbReduce(s, { type: "skip", step });
  s = onbReduce(s, { type: "tone", tone: "ty" });
  s = onbReduce(s, { type: "detected", direction: { niche: "blog", subtype: "", source: "ai" } });
  s = onbReduce(s, { type: "confirm" });
  s = onbReduce(s, { type: "refine_ok" });
  s = onbReduce(s, {
    type: "results",
    results: { headlines: [{ text: "Хук один", caption: "" }], hooks: [], scripts: [], checks: [], generatedAt: "2026-11-25T00:00:00Z" },
  });
  return onbReduce(s, { type: "complete", at: "2026-11-25T00:01:00Z" });
}

function renderChat() {
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <OnboardingChat variant="tab" initialState={resultsState()} onDone={vi.fn()} />
    </LangProvider>,
  );
  return screen.getByTestId("chat-composer");
}

describe("after «Всё верно» messages stay at the bottom and never reopen «Уточнить»", () => {
  it("an ordinary message goes to the help chat, not to {type: refine}", async () => {
    help.mockResolvedValue({ ok: true, intent: "help", answer: { kind: "text", text: "Понял" } });
    save.mockResolvedValue({ ok: true });
    const box = renderChat();
    expect(box.getAttribute("placeholder")).toBe("Напиши ответ…");
    fireEvent.change(box, { target: { value: "Спасибо за хуки" } });
    fireEvent.keyDown(box, { key: "Enter" });
    await waitFor(() => expect(screen.getByText("Понял")).toBeTruthy());
    expect(act).not.toHaveBeenCalled();
    const call = help.mock.calls[0]![0] as { data: { turn: { keep: boolean } } };
    expect(call.data.turn.keep).toBe(true);
    expect(screen.getByTestId("chat-help-turn").textContent).toContain("Спасибо за хуки");
  });

  it("a hook-rewrite request rewrites the hooks and answers at the bottom, step stays results", async () => {
    help.mockResolvedValue({ ok: true, intent: "hooks", answer: { kind: "text", text: "" } });
    const next = { ...resultsState(), results: { headlines: [{ text: "Новый хук", caption: "" }], hooks: [], scripts: [], checks: [], generatedAt: "x" } };
    act.mockResolvedValue({ ok: true, available: true, state: next, completedAt: next.completedAt, reply: "Переписал хуки под твою просьбу:\n1. Новый хук" });
    save.mockResolvedValue({ ok: true });
    const box = renderChat();
    fireEvent.change(box, { target: { value: "Сделай хуки смешнее" } });
    fireEvent.keyDown(box, { key: "Enter" });
    await waitFor(() => expect(screen.getByTestId("chat-help-turn").textContent).toContain("Новый хук"));
    const action = (act.mock.calls[0]![0] as { data: { action: { type: string } } }).data.action;
    expect(action.type).toBe("rewrite");
    expect(screen.queryByText("Что поменять?")).toBeNull();
  });
});
