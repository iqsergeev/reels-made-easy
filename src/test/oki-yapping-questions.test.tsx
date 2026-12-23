import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/lib/cabinet-help.functions", () => ({ askCabinetHelp: vi.fn() }));
vi.mock("@/lib/oki-voice-help-client", () => ({ askCabinetHelpMaybeVoice: vi.fn() }));
vi.mock("@/lib/chat-proactive.functions", () => ({ getChatProactiveState: vi.fn(async () => null) }));
vi.mock("@/lib/onboarding-chat.functions", () => ({ getChatHelpTurns: vi.fn(async () => ({ ok: true, helpTurns: [] })) }));
vi.mock("@/lib/oki-voice.functions", () => ({ getOkiVoiceStatus: vi.fn(async () => ({ available: false })), transcribeOkiSpeech: vi.fn() }));
vi.mock("@/lib/account-analysis.functions", () => ({
  requestChatAccountAnalysis: vi.fn(),
  saveChatAccountAnalysisTurn: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/lib/yapping-drafts.functions", () => ({
  generateOkiYappingScenarios: vi.fn(),
  saveYappingDrafts: vi.fn(),
  listYappingDrafts: vi.fn(async () => []),
  markYappingDraftRecorded: vi.fn(),
  deleteYappingDraft: vi.fn(),
}));

import { AssistantChat } from "@/components/cabinet/AssistantChat";
import { LangProvider } from "@/lib/i18n";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe("Сценарий · Яппинг в чате OKI", () => {
  it("после запуска «Яппинг» сразу открывается карточка подготовки сценария (1 или 3, 9:16 или 16:9) без вывода цены в кредитах", async () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AssistantChat onReady={vi.fn()} plan="active" />
      </LangProvider>,
    );
    fireEvent.click(await screen.findByTestId("oki-scenario-card-yapping"));
    const setupCard = await screen.findByTestId("oki-yapping-setup-card");
    expect(setupCard).toBeVisible();
    expect(setupCard).toHaveTextContent("Яппинг - подготовка сценария");
    expect(setupCard).toHaveTextContent("1 сценарий");
    expect(setupCard).toHaveTextContent("3 сценария на день");
    expect(setupCard).toHaveTextContent("Вертикально 9:16");
    expect(setupCard).toHaveTextContent("Горизонтально 16:9");
    expect(setupCard.textContent).not.toMatch(/кредит|списано/i);
    expect(screen.queryByTestId("oki-scenario-flow")).not.toBeInTheDocument();
  });

  it.each([
    [{ plan: "demo" as const }],
    [{ plan: "active" as const, admin: true }],
    [{ plan: "demo" as const, admin: true, legacyProductionAccess: true }],
  ])("карточка Яппинга держится в ленте (%o)", async (props) => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AssistantChat onReady={vi.fn()} {...props} />
      </LangProvider>,
    );
    fireEvent.click(await screen.findByTestId("oki-scenario-card-yapping"));
    await waitFor(() => expect(screen.getByTestId("oki-yapping-setup-card")).toBeInTheDocument());
  });
});
