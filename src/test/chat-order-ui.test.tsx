import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const act = vi.fn();
const help = vi.fn();
vi.mock("@/lib/onboarding-chat.functions", () => ({
  getOnboardingChat: vi.fn(),
  onboardingChatAct: (...args: unknown[]) => act(...args),
}));
vi.mock("@/lib/cabinet-help.functions", () => ({
  askCabinetHelp: (...args: unknown[]) => help(...args),
}));

import { OnboardingChat } from "@/components/cabinet/OnboardingChat";
import { LangProvider } from "@/lib/i18n";
import { ONB_START, applyOnboardingTier, onbReduce } from "@/lib/onboarding-chat";

afterEach(() => {
  cleanup();
  act.mockReset();
  help.mockReset();
});

function resultsState() {
  let s = applyOnboardingTier(ONB_START, true);
  s = onbReduce(s, { type: "answer", step: "who", text: "Психолог" });
  for (const step of ["what", "whom", "goal", "links", "combined"] as const)
    s = onbReduce(s, { type: "skip", step });
  s = onbReduce(s, { type: "tone", tone: "ty" });
  s = onbReduce(s, { type: "detected", direction: { niche: "blog", subtype: "", source: "ai" } });
  s = onbReduce(s, { type: "confirm" });
  s = onbReduce(s, { type: "refine_ok" });
  s = onbReduce(s, {
    type: "results",
    results: {
      headlines: [{ text: "Хук один", caption: "Текст" }],
      hooks: [{ text: "Хук два", caption: "Текст" }],
      scripts: [],
      checks: [],
      generatedAt: "2026-11-25T00:00:00Z",
    },
  });
  return onbReduce(s, { type: "complete", at: "2026-11-25T00:01:00Z" });
}

describe("OnboardingChat timeline after a ready video", () => {
  it("shows the new user message under the ready card from the first paint, without jumping", async () => {
    let resolveHelp: (value: unknown) => void = () => {};
    help.mockReturnValue(
      new Promise((resolve) => {
        resolveHelp = resolve;
      }),
    );
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <OnboardingChat variant="tab" initialState={resultsState()} onDone={vi.fn()}>
          <div data-testid="chat-ready">Готовый ролик</div>
        </OnboardingChat>
      </LangProvider>,
    );
    const composer = screen.getByTestId("chat-composer");
    fireEvent.change(composer, { target: { value: "Как перенести публикацию на другой день?" } });
    fireEvent.keyDown(composer, { key: "Enter", shiftKey: false });

    const pending = await screen.findByTestId("chat-pending-turn");
    const ready = screen.getByTestId("chat-ready");
    expect(pending).toHaveTextContent("Как перенести публикацию на другой день?");
    expect(ready.compareDocumentPosition(pending) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    resolveHelp({ ok: true, intent: "help", answer: { kind: "text", text: "Открой календарь и смени дату." } });
    await waitFor(() => expect(screen.getByTestId("chat-help-turn")).toBeInTheDocument());
    const done = screen.getByTestId("chat-help-turn");
    expect(screen.getByTestId("chat-ready").compareDocumentPosition(done) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByTestId("chat-pending-turn")).toBeNull();
  });
});


describe("OnboardingChat casual messages", () => {
  it("does not save small talk as a profile answer and clears the composer", async () => {
    help.mockResolvedValue({
      ok: true,
      intent: "hooks",
      answer: { kind: "text", text: "should not be used as a hook request" },
    });
    act.mockResolvedValue({ ok: true, available: true, state: ONB_START });
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <OnboardingChat variant="tab" initialState={applyOnboardingTier(ONB_START, true)} onDone={vi.fn()} />
      </LangProvider>,
    );
    const composer = screen.getByTestId("chat-composer");
    fireEvent.change(composer, { target: { value: "Тут?" } });
    fireEvent.keyDown(composer, { key: "Enter", shiftKey: false });
    expect((composer as HTMLTextAreaElement).value).toBe("");
    await waitFor(() => expect(screen.getByTestId("chat-help-turn")).toBeInTheDocument());
    expect(act).not.toHaveBeenCalled();
    expect(screen.getByTestId("chat-help-turn")).toHaveTextContent("Тут?");
    expect(screen.queryByText("Тут?", { selector: "[data-role=user] button" })).toBeNull();
  });

  it("does not save «Да Здорово как дела» as a direction", async () => {
    help.mockResolvedValue({
      ok: true,
      intent: "help",
      answer: { kind: "text", text: "Я здесь. Напиши направление своими словами." },
    });
    const who = applyOnboardingTier(ONB_START, true);
    // start from default who; sending casual must not call pick/answer
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <OnboardingChat variant="tab" initialState={who} onDone={vi.fn()} />
      </LangProvider>,
    );
    const composer = screen.getByTestId("chat-composer");
    fireEvent.change(composer, { target: { value: "Да Здорово как дела" } });
    fireEvent.keyDown(composer, { key: "Enter", shiftKey: false });
    expect((composer as HTMLTextAreaElement).value).toBe("");
    await waitFor(() => expect(screen.getByTestId("chat-help-turn")).toHaveTextContent("Да Здорово как дела"));
    expect(act).not.toHaveBeenCalled();
  });
});
