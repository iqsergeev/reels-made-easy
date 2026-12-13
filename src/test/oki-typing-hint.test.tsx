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

describe("Пустой чат: подсказка, когда человек начал печатать", () => {
  it("появляется с первым текстом, пропадает, если стереть, поле остаётся на стартовом экране", async () => {
    const onReady = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AssistantChat onReady={onReady} />
      </LangProvider>,
    );
    await waitFor(() => expect(screen.getByTestId("assistant-start")).toBeTruthy());
    expect(screen.queryByTestId("assistant-typing-hint")).toBeNull();

    const input = screen.getByTestId("assistant-input");
    fireEvent.focus(input);
    // Только фокус - подсказки ещё нет.
    expect(screen.queryByTestId("assistant-typing-hint")).toBeNull();
    // Одни пробелы - тоже нет.
    fireEvent.change(input, { target: { value: "   " } });
    expect(screen.queryByTestId("assistant-typing-hint")).toBeNull();

    fireEvent.change(input, { target: { value: "при" } });
    const hint = screen.getByTestId("assistant-typing-hint");
    expect(hint.textContent).toContain("Привет! Что сделаем сегодня?");
    expect(hint.textContent).not.toMatch(/—/);
    // Поле по-прежнему на стартовом экране, по центру.
    expect(screen.getByTestId("assistant-start")).toBeTruthy();
    expect(screen.queryByTestId("assistant-composer")).toBeNull();

    fireEvent.change(input, { target: { value: "" } });
    expect(screen.queryByTestId("assistant-typing-hint")).toBeNull();
  });
});
