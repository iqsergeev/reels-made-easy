import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const ask = vi.fn();
vi.mock("@/lib/cabinet-help.functions", () => ({ askCabinetHelp: (a: unknown) => ask(a) }));
vi.mock("@/lib/oki-voice-help-client", () => ({
  askCabinetHelpMaybeVoice: (a: { question: string; context: unknown; turn?: unknown; voice?: boolean }) =>
    ask({ data: { question: a.question, context: a.context, turn: a.turn, voice: a.voice } }),
}));
vi.mock("@/lib/chat-proactive.functions", () => ({ getChatProactiveState: async () => null }));
vi.mock("@/lib/onboarding-chat.functions", () => ({
  getChatHelpTurns: vi.fn(async () => ({ ok: true, helpTurns: [] })),
}));
vi.mock("@/lib/oki-text-mode.functions", () => ({ getOkiTextMode: async () => "openai-smart" }));
vi.mock("@/lib/mcp-status.functions", () => ({
  getMcpStatus: async () => ({ ok: true, connected: false, lastUsedAt: null, client: null, keys: 0, reachable: null, clients: {} }),
}));
vi.mock("@/lib/oki-voice.functions", () => ({
  getOkiVoiceStatus: async () => ({ available: false }),
  transcribeOkiSpeech: vi.fn(),
}));
vi.mock("@/lib/account-analysis.functions", () => ({
  requestChatAccountAnalysis: vi.fn(),
  saveChatAccountAnalysis: vi.fn(),
}));
vi.mock("@/lib/oki-new-chat", () => ({ startOkiConversation: vi.fn() }));

import { AssistantChat } from "@/components/cabinet/AssistantChat";
import { LangProvider } from "@/lib/i18n";

afterEach(() => {
  cleanup();
  ask.mockReset();
  window.localStorage.clear();
});

beforeEach(() => {
  ask.mockResolvedValue({
    ok: true,
    intent: "help",
    answer: { kind: "text", text: "Давай я сам подключу аккаунт вместе с тобой." },
  });
});

function wrap(props: Partial<React.ComponentProps<typeof AssistantChat>> = {}) {
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <AssistantChat initialTurns={[]} {...props} />
    </LangProvider>,
  );
}

describe("чипы следующих шагов OKI", () => {
  it("показывает 2-4 чипа под ответом «Что ты умеешь?»", async () => {
    wrap({
      initialTurns: [{ id: "cap", at: 1, user: "Что ты умеешь?", answer: { kind: "text", text: "Могу разобрать аккаунт и задать вопросы." } }],
    });
    const chips = await screen.findByTestId("oki-next-steps");
    const buttons = chips.querySelectorAll("button");
    expect(buttons.length).toBeGreaterThanOrEqual(2);
    expect(buttons.length).toBeLessThanOrEqual(4);
    expect(chips.querySelectorAll("button").length).toBeGreaterThanOrEqual(2);
    expect(chips).not.toHaveTextContent("Поставить в медиаплан");
  });

  it("чипы только у последнего ответа и клик отправляет шаг OKI", async () => {
    wrap({
      initialTurns: [
        { id: "a", at: 1, user: "Первый", answer: { kind: "text", text: "Старый ответ" } },
        { id: "b", at: 2, user: "Второй", answer: { kind: "text", text: "Свежий ответ" } },
      ],
    });
    const chips = await screen.findByTestId("oki-next-steps");
    expect(screen.getAllByTestId("oki-next-steps")).toHaveLength(1);
    expect(chips.compareDocumentPosition(screen.getByText("Свежий ответ")) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Подключить аккаунт" }));
    await waitFor(() => expect(ask).toHaveBeenCalled());
    expect(ask.mock.calls[0]?.[0]?.data?.question).toBe("Подключить аккаунт");
  });

  it("прячет чипы, пока OKI думает", async () => {
    let resolveAsk: (v: unknown) => void = () => {};
    ask.mockImplementation(() => new Promise((resolve) => { resolveAsk = resolve; }));
    wrap({
      initialTurns: [{ id: "a", at: 1, user: "Привет", answer: { kind: "text", text: "Я на связи." } }],
    });
    expect(await screen.findByTestId("oki-next-steps")).toBeVisible();
    fireEvent.change(screen.getByTestId("assistant-input"), { target: { value: "Как дела с роликами?" } });
    fireEvent.click(screen.getByTestId("assistant-send"));
    await waitFor(() => expect(screen.queryByTestId("oki-next-steps")).toBeNull());
    resolveAsk({ ok: true, intent: "help", answer: { kind: "text", text: "Сейчас подскажу." } });
    expect(await screen.findByTestId("oki-next-steps")).toBeVisible();
  });

  it("не показывает сырую метку модели", async () => {
    wrap({
      initialTurns: [{
        id: "a",
        at: 1,
        user: "Что дальше?",
        answer: { kind: "text", text: "Могу прямо сейчас сделать карусель.\n[[oki-next:carousel,images]]" },
      }],
    });
    expect(await screen.findByText("Могу прямо сейчас сделать карусель.")).toBeVisible();
    expect(screen.queryByText(/oki-next/)).toBeNull();
    expect(screen.getByTestId("oki-next-steps").querySelectorAll("button").length).toBeGreaterThanOrEqual(2);
  });

  it("не показывает «Поставить в медиаплан», если в сообщении нет видео", async () => {
    const answer = "Сейчас придумаю идеи Reels. Напиши, что продаёшь или про какую тему снимать.";
    wrap({
      initialTurns: [{ id: "a", at: 1, user: "Придумать Reels", answer: { kind: "text", text: answer } }],
      socialAccounts: [{ id: "ig-1", platform: "instagram", username: "demo" }],
    });
    expect(await screen.findByText(answer)).toBeVisible();
    expect(screen.queryByText("Поставить в медиаплан")).toBeNull();
  });

  it("после выбора «Сделать видео с подложкой» не показывает общие чипы, даже на следующем шаге", async () => {
    wrap({
      initialTurns: [
        { id: "a", at: 1, user: "Сделать видео с подложкой", answer: { kind: "text", text: "Прикрепи видео из галереи в чат." } },
        { id: "b", at: 2, user: "Сейчас найду", answer: { kind: "text", text: "Жду видео." } },
      ],
    });
    expect(await screen.findByText("Жду видео.")).toBeVisible();
    expect(screen.queryByTestId("oki-next-steps")).toBeNull();
    expect(screen.queryByRole("button", { name: "Подключить аккаунт" })).toBeNull();
  });

  it("не рисует повтор того же ответа после «Поставить в медиаплан»", async () => {
    const answer = "Один и тот же ответ про ролики.";
    wrap({
      initialTurns: [
        { id: "a", at: 1, user: "Сделай рилс", answer: { kind: "text", text: answer } },
        { id: "b", at: 2, user: "Поставить в медиаплан", answer: { kind: "text", text: answer } },
      ],
    });
    expect(await screen.findByText("Сделай рилс")).toBeVisible();
    expect(screen.getAllByText(answer)).toHaveLength(1);
    expect(screen.queryByText("Поставить в медиаплан")).toBeNull();
  });
});
