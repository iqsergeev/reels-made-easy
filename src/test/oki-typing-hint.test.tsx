import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/lib/cabinet-help.functions", () => ({ askCabinetHelp: vi.fn() }));
vi.mock("@/lib/oki-voice-help-client", () => ({ askCabinetHelpMaybeVoice: vi.fn() }));
vi.mock("@/lib/chat-proactive.functions", () => ({ getChatProactiveState: vi.fn(async () => null) }));
vi.mock("@/lib/onboarding-chat.functions", () => ({ getChatHelpTurns: vi.fn(async () => ({ ok: true, helpTurns: [] })) }));
vi.mock("@/lib/oki-voice.functions", () => ({ getOkiVoiceStatus: vi.fn(async () => ({ available: false })), transcribeOkiSpeech: vi.fn() }));

import { AssistantChat } from "@/components/cabinet/AssistantChat";
import { LangProvider } from "@/lib/i18n";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe("Пустой чат: без подсказки при вводе и стирании текста", () => {
  it("не показывает «Привет! Что сделаем сегодня?» ни при вводе, ни при стирании, поле остаётся на стартовом экране", async () => {
    const onReady = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AssistantChat onReady={onReady} />
      </LangProvider>,
    );
    await waitFor(() => expect(screen.getByTestId("assistant-focused-start")).toBeTruthy());
    expect(screen.queryByTestId("assistant-typing-hint")).toBeNull();

    const input = screen.getByTestId("assistant-input");
    fireEvent.focus(input);
    // Только фокус - подсказки ещё нет.
    expect(screen.queryByTestId("assistant-typing-hint")).toBeNull();
    // Одни пробелы - тоже нет.
    fireEvent.change(input, { target: { value: "   " } });
    expect(screen.queryByTestId("assistant-typing-hint")).toBeNull();

    fireEvent.change(input, { target: { value: "при" } });
    expect(screen.queryByTestId("assistant-typing-hint")).toBeNull();
    expect(document.body.textContent).not.toContain("Что сделаем сегодня");
    expect(document.body.textContent).not.toContain("Допиши мысль");
    // Стартовый экран на месте, поле ввода закреплено внизу.
    expect(screen.getByTestId("assistant-focused-start")).toBeTruthy();
    expect(screen.getByTestId("assistant-composer")).toContainElement(input);

    // Стираем по частям и полностью - подсказки нет.
    fireEvent.change(input, { target: { value: "п" } });
    expect(screen.queryByTestId("assistant-typing-hint")).toBeNull();
    fireEvent.change(input, { target: { value: "" } });
    expect(screen.queryByTestId("assistant-typing-hint")).toBeNull();
    expect(document.body.textContent).not.toContain("Допиши мысль");
    // Справка встроена в тот же стартовый экран и не открывается сама.
    expect(screen.queryByTestId("assistant-start-capability-reply")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Что ты умеешь?" }));
    expect(screen.getByTestId("assistant-focused-start")).toContainElement(
      screen.getByTestId("assistant-start-capability-reply"),
    );
  });
});
