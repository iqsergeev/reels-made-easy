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
import { ru } from "@/lib/cabinet-i18n/ru";
import { ASSISTANT_IDENTITY_RU } from "@/lib/cabinet-help";
import { ONB_START, applyOnboardingTier } from "@/lib/onboarding-chat";

afterEach(() => {
  cleanup();
  act.mockReset();
  help.mockReset();
  save.mockReset();
  turns.mockReset();
});

function renderFreeChat() {
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <OnboardingChat
        variant="tab"
        initialState={applyOnboardingTier(ONB_START, false)}
        onDone={vi.fn()}
      />
    </LangProvider>,
  );
  return screen.getByTestId("chat-composer");
}

describe("off-topic questions on the express-unpacking step", () => {
  it("does not treat «кто твой создатель» as a direction and asks the step again", async () => {
    help.mockResolvedValue({
      ok: true,
      intent: "help",
      answer: { kind: "text", text: ASSISTANT_IDENTITY_RU },
    });
    save.mockResolvedValue({ ok: true });
    const box = renderFreeChat();
    // Вступление само просит написать, чем занимаешься: отдельного вопроса на старте нет.
    expect(screen.queryByText(ru.onboardingChat.q.focus)).toBeNull();
    expect(screen.getByText(/Смотри, тебе первым делом нужно пройти экспресс-распаковку/)).toBeInTheDocument();
    fireEvent.change(box, { target: { value: "кто твой создатель" } });
    fireEvent.keyDown(box, { key: "Enter" });
    await waitFor(() => expect(screen.getByTestId("chat-help-turn").textContent).toContain(ASSISTANT_IDENTITY_RU));
    expect(act).not.toHaveBeenCalled();
    const helpTurn = screen.getByTestId("chat-help-turn");
    expect(helpTurn.textContent).toContain("кто твой создатель");
    // Вопрос шага повторён после ответа.
    expect((helpTurn.textContent?.match(/Какое у тебя направление/g) ?? []).length).toBeGreaterThanOrEqual(1);
  });

  it("answers another off-topic question and returns to the step", async () => {
    help.mockResolvedValue({
      ok: true,
      intent: "help",
      answer: { kind: "text", text: "Я помогу с распаковкой - сначала напиши направление." },
    });
    save.mockResolvedValue({ ok: true });
    const box = renderFreeChat();
    fireEvent.change(box, { target: { value: "что тут делать" } });
    fireEvent.keyDown(box, { key: "Enter" });
    await waitFor(() => expect(screen.getByTestId("chat-help-turn").textContent).toContain("сначала напиши направление"));
    expect(act).not.toHaveBeenCalled();
    expect(screen.getByTestId("chat-help-turn").textContent).toContain(ru.onboardingChat.q.focus);
  });

  it("still sends a real direction as the step answer", async () => {
    const next = applyOnboardingTier(ONB_START, false);
    act.mockResolvedValue({ ok: true, available: true, state: next, completedAt: null });
    const box = renderFreeChat();
    fireEvent.change(box, { target: { value: "Я риелтор в Казани" } });
    fireEvent.keyDown(box, { key: "Enter" });
    await waitFor(() => expect(act).toHaveBeenCalled());
    expect(help).not.toHaveBeenCalled();
    const action = (act.mock.calls[0]![0] as { data: { action: { type: string; step?: string; text?: string } } }).data.action;
    expect(action).toEqual({ type: "answer", step: "focus", text: "Я риелтор в Казани" });
  });
});
