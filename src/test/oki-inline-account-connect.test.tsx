import { afterEach, describe, expect, it, vi } from "vitest";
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

import { OkiAccountConnectCard } from "@/components/cabinet/OkiAccountConnectCard";
import { AssistantChat } from "@/components/cabinet/AssistantChat";
import { LangProvider } from "@/lib/i18n";
import { connectAccountGuide, okiChatSuggestionChips, okiChipGuideAnswer } from "@/lib/oki-next-steps";
import { parseConnectReturn } from "@/lib/instagram-connect";

afterEach(() => {
  cleanup();
  ask.mockReset();
  window.localStorage.clear();
});

describe("OKI inline account connect", () => {
  it("okiChipGuideAnswer returns connect_account CTA without sending user to Accounts tab", () => {
    const answer = okiChipGuideAnswer("Подключить аккаунт", null, "ru");
    expect(answer).not.toBeNull();
    expect(answer?.cta).toBe("connect_account");
    expect(answer?.text).toBe(connectAccountGuide("ru", false));
    expect(answer?.text).not.toMatch(/cabinet:socials|Зайди в|zernio|—/i);
    expect(
      okiChatSuggestionChips("ru", "Подключить аккаунт", {
        answerCta: "connect_account",
        lastAnswer: answer?.text,
      }),
    ).toEqual([]);
  });

  it("parseConnectReturn accepts from=chat for same-tab OAuth return", () => {
    const parsed = parseConnectReturn("?ig=chat&connected=instagram&accountId=acc_123&username=demo.user");
    expect(parsed).toEqual({
      from: "chat",
      ok: true,
      platform: "instagram",
      accountId: "acc_123",
      username: "demo.user",
    });
  });

  it("OkiAccountConnectCard triggers real connect handler, shows connected accounts, and handles errors in monochrome", async () => {
    const onConnect = vi
      .fn()
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({ ok: false, error: "Не удалось открыть окно входа. Попробуй ещё раз." });

    render(
      <OkiAccountConnectCard
        lang="ru"
        autopostActive={true}
        socialAccounts={[{ id: "acc-1", platform: "instagram", username: "alex.sergeev_live" }]}
        facebookPageName="xReels Page"
        onConnect={onConnect}
      />,
    );

    expect(screen.getByTestId("oki-connected-accounts")).toHaveTextContent("@alex.sergeev_live");
    expect(screen.getByTestId("oki-connected-accounts")).toHaveTextContent("xReels Page");
    expect(screen.getByTestId("oki-connect-instagram")).toHaveTextContent("Добавить ещё");
    expect(screen.getByTestId("oki-connect-tiktok")).toHaveTextContent("Подключить");
    expect(screen.getByTestId("oki-connect-facebook")).toHaveTextContent("Подключить");

    fireEvent.click(screen.getByTestId("oki-connect-instagram"));
    await waitFor(() => expect(onConnect).toHaveBeenCalledWith("instagram", true));
    expect(screen.getByTestId("oki-connect-opened")).toHaveTextContent("Окно входа открылось");

    fireEvent.click(screen.getByTestId("oki-connect-tiktok"));
    await waitFor(() => expect(onConnect).toHaveBeenCalledWith("tiktok", false));
    expect(screen.getByTestId("oki-connect-error")).toHaveTextContent("Не удалось открыть окно входа");
    expect(screen.getByTestId("oki-account-connect-card").textContent).not.toMatch(/zernio/i);
  });

  it("AssistantChat renders inline connect card inside chat without redirecting or showing quick-reply chips", async () => {
    const onOpenSection = vi.fn();
    const onConnectSocial = vi.fn().mockResolvedValue({ ok: true });

    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AssistantChat
          plan="active"
          autopostActive={true}
          onOpenSection={onOpenSection}
          onConnectSocial={onConnectSocial}
          initialTurns={[
            {
              id: "turn-connect",
              at: 1766300000000,
              user: "Подключить аккаунт",
              answer: {
                kind: "text",
                cta: "connect_account",
                text: connectAccountGuide("ru", false),
              },
            },
          ]}
        />
      </LangProvider>,
    );

    const card = await screen.findByTestId("oki-account-connect-card");
    expect(card).toBeInTheDocument();
    expect(screen.queryByTestId("oki-next-steps")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Сделать видео с подложкой" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("oki-connect-instagram"));
    await waitFor(() => expect(onConnectSocial).toHaveBeenCalledWith("instagram", false));
    expect(onOpenSection).not.toHaveBeenCalled();
  });
});
