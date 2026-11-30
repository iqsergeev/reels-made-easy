import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const act = vi.fn();
const help = vi.fn();
const save = vi.fn();
vi.mock("@/lib/onboarding-chat.functions", () => ({
  getOnboardingChat: vi.fn(),
  onboardingChatAct: (...a: unknown[]) => act(...a),
  saveChatHelpTurn: (...a: unknown[]) => save(...a),
  getChatHelpTurns: vi.fn(),
}));
vi.mock("@/lib/cabinet-help.functions", () => ({
  askCabinetHelp: (...a: unknown[]) => help(...a),
}));

import { OnboardingChat } from "@/components/cabinet/OnboardingChat";
import { LangProvider } from "@/lib/i18n";
import { ONB_START, applyOnboardingTier } from "@/lib/onboarding-chat";

afterEach(() => {
  cleanup();
  act.mockReset();
  help.mockReset();
  save.mockReset();
});

describe("порядок «Хай» → «ничем» в чате (1.166)", () => {
  it("второе сообщение, пока я печатаю, ждёт ответа и встаёт ниже первого", async () => {
    let answerHelp: (v: unknown) => void = () => {};
    help.mockReturnValue(new Promise((r) => (answerHelp = r)));
    save.mockResolvedValue({ ok: true });
    act.mockReturnValue(new Promise(() => {}));
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <OnboardingChat variant="tab" initialState={applyOnboardingTier(ONB_START, false)} onDone={vi.fn()} />
      </LangProvider>,
    );
    const box = screen.getByTestId("chat-composer");
    fireEvent.change(box, { target: { value: "Хай" } });
    fireEvent.keyDown(box, { key: "Enter" });
    await waitFor(() => expect(help).toHaveBeenCalledTimes(1));
    // Пока я печатаю, «ничем» не теряется и не обгоняет «Хай».
    fireEvent.change(box, { target: { value: "ничем" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(screen.getByTestId("chat-queued").textContent).toContain("ничем");
    expect(act).not.toHaveBeenCalled();
    answerHelp({ ok: true, intent: "help", answer: { kind: "text", text: "Привет!" } });
    await waitFor(() => expect(act).toHaveBeenCalledTimes(1));
    const text = screen.getByTestId("onb-scroller").textContent ?? "";
    expect(text.indexOf("Хай")).toBeGreaterThan(-1);
    expect(text.indexOf("Хай")).toBeLessThan(text.indexOf("Привет!"));
    expect(text.indexOf("Привет!")).toBeLessThan(text.lastIndexOf("ничем"));
  });
});
