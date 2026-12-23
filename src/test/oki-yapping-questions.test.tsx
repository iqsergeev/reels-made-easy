import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const ask = vi.fn();
const startConversation = vi.fn();
vi.mock("@/lib/oki-new-chat", () => ({ startOkiConversation: () => startConversation() }));
vi.mock("@/lib/account-analysis.functions", () => ({
  requestChatAccountAnalysis: vi.fn(),
  saveChatAccountAnalysis: vi.fn(),
}));
vi.mock("@/lib/cabinet-help.functions", () => ({ askCabinetHelp: (a: unknown) => ask(a) }));
vi.mock("@/lib/oki-voice-help-client", () => ({
  askCabinetHelpMaybeVoice: (a: { question: string; context: unknown; turn?: unknown; voice?: boolean }) =>
    ask({ data: { question: a.question, context: a.context, turn: a.turn, voice: a.voice } }),
}));
vi.mock("@/lib/chat-proactive.functions", () => ({ getChatProactiveState: vi.fn(async () => null) }));
vi.mock("@/lib/onboarding-chat.functions", () => ({
  getChatHelpTurns: vi.fn(async () => ({ ok: true, helpTurns: [], conversationId: null })),
}));
vi.mock("@/lib/oki-voice.functions", () => ({
  getOkiVoiceStatus: vi.fn(async () => ({ available: false })),
  transcribeOkiSpeech: vi.fn(),
}));

import { AssistantChat } from "@/components/cabinet/AssistantChat";
import { LangProvider } from "@/lib/i18n";

afterEach(() => {
  cleanup();
  ask.mockReset();
  startConversation.mockReset();
  window.localStorage.clear();
});

describe("Сценарий · Яппинг в чате OKI", () => {
  it("после запуска «Яппинг» под приветствием видны все 4 вопроса пошагово", async () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AssistantChat onReady={vi.fn()} plan="active" />
      </LangProvider>,
    );
    fireEvent.click(await screen.findByTestId("oki-scenario-card-yapping"));
    expect(await screen.findByText(/Ответь на 4 вопроса/)).toBeInTheDocument();
    const flow = await screen.findByTestId("oki-scenario-flow");
    // Вопросы стоят в ленте прямо под ответом OKI
    expect(screen.getByTestId("oki-scenario-flow-inline")).toContainElement(flow);
    expect(screen.getByTestId("assistant-composer")).not.toContainElement(flow);
    expect(flow).toBeVisible();
    expect(within(flow).getByText("Какую тему разбираем в яппинге?")).toBeVisible();
    fireEvent.click(within(flow).getByText("Спорная мысль по моей нише"));
    expect(within(flow).getByText("Какая длительность ролика?")).toBeVisible();
    await waitFor(() => expect(screen.getByTestId("oki-scenario-flow")).toBeInTheDocument());
  });
  it.each([
    [{ plan: "demo" as const }],
    [{ plan: "active" as const, admin: true }],
    [{ plan: "demo" as const, admin: true, legacyProductionAccess: true }],
  ])("вопросы держатся после печати ответа (%o)", async (props) => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AssistantChat onReady={vi.fn()} {...props} />
      </LangProvider>,
    );
    fireEvent.click(await screen.findByTestId("oki-scenario-card-yapping"));
    await new Promise((r) => setTimeout(r, 4000));
    expect(screen.getByTestId("oki-scenario-flow")).toBeInTheDocument();
  }, 10000);
});
