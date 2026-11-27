import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const load = vi.fn();
const save = vi.fn();
const help = vi.fn();
vi.mock("@/lib/onboarding-chat.functions", () => ({
  getOnboardingChat: (...a: unknown[]) => load(...a),
  onboardingChatAct: vi.fn(),
  saveChatHelpTurn: (...a: unknown[]) => save(...a),
}));
vi.mock("@/lib/cabinet-help.functions", () => ({
  askCabinetHelp: (...a: unknown[]) => help(...a),
}));

import { OnboardingChat } from "@/components/cabinet/OnboardingChat";
import { LangProvider } from "@/lib/i18n";
import { ONB_START, applyOnboardingTier } from "@/lib/onboarding-chat";
import { ru } from "@/lib/cabinet-i18n/ru";

afterEach(() => {
  cleanup();
  load.mockReset();
  save.mockReset();
  help.mockReset();
});

describe("chat history survives a reload", () => {
  it("shows saved messages and replies from the server, in order, without typing dots", async () => {
    load.mockResolvedValue({
      ok: true,
      available: true,
      completedAt: null,
      state: applyOnboardingTier({ ...ONB_START }, true),
      helpTurns: [
        { id: "a", at: 100, user: "Тут?", answer: { kind: "text", text: "Тут, на связи!" } },
        { id: "b", at: 200, user: "Ок" },
      ],
    });
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <OnboardingChat variant="tab" onDone={vi.fn()} />
      </LangProvider>,
    );
    await waitFor(() => expect(screen.getByText("Тут?")).toBeTruthy());
    expect(screen.getByText("Тут, на связи!")).toBeTruthy();
    const turns = screen.getAllByTestId(/chat-(help|pending)-turn/);
    expect(turns.map((t) => t.textContent)).toEqual([expect.stringContaining("Тут?"), expect.stringContaining("Ок")]);
    expect(turns[1]!.querySelector('[role="status"]')).toBeNull();
  });

  it("saves the message right away and again with the reply", async () => {
    load.mockResolvedValue({ ok: true, available: true, completedAt: null, state: applyOnboardingTier({ ...ONB_START }, true), helpTurns: [] });
    save.mockResolvedValue({ ok: true });
    help.mockResolvedValue({ ok: true, intent: "help", answer: { kind: "text", text: "Я тут" } });
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <OnboardingChat variant="tab" onDone={vi.fn()} />
      </LangProvider>,
    );
    const box = await screen.findByTestId("chat-composer");
    fireEvent.change(box, { target: { value: "Тут?" } });
    fireEvent.keyDown(box, { key: "Enter" });
    await waitFor(() => {
      const turn = screen.getByTestId("chat-help-turn").textContent ?? "";
      expect(turn).toContain("Я тут");
      expect(turn).toContain(ru.onboardingChat.q.who);
    });
    expect(save).toHaveBeenCalledTimes(2);
    const first = save.mock.calls[0]![0] as { data: { turn: { user: string; answer?: unknown } } };
    const second = save.mock.calls[1]![0] as { data: { turn: { user: string; answer?: unknown } } };
    expect(first.data.turn.user).toBe("Тут?");
    expect(first.data.turn.answer).toBeUndefined();
    expect(second.data.turn.answer).toEqual({
      kind: "text",
      text: `Я тут\n\n${ru.onboardingChat.q.who}`,
    });
  });
});
