import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const requestAnalysis = vi.fn();
vi.mock("@/lib/cabinet-help.functions", () => ({ askCabinetHelp: vi.fn() }));
vi.mock("@/lib/oki-voice-help-client", () => ({ askCabinetHelpMaybeVoice: vi.fn() }));
vi.mock("@/lib/chat-proactive.functions", () => ({ getChatProactiveState: vi.fn(async () => null) }));
vi.mock("@/lib/onboarding-chat.functions", () => ({ getChatHelpTurns: vi.fn(async () => ({ ok: true, helpTurns: [] })) }));
vi.mock("@/lib/oki-voice.functions", () => ({ getOkiVoiceStatus: vi.fn(async () => ({ available: false })), transcribeOkiSpeech: vi.fn() }));
vi.mock("@/lib/account-analysis.functions", () => ({
  requestChatAccountAnalysis: (a: unknown) => requestAnalysis(a),
  saveChatAccountAnalysisTurn: vi.fn(async () => ({ ok: true })),
}));

import { AssistantChat } from "@/components/cabinet/AssistantChat";
import { LangProvider } from "@/lib/i18n";

afterEach(() => {
  cleanup();
  requestAnalysis.mockReset();
  window.localStorage.clear();
});

function renderChat(props: Partial<React.ComponentProps<typeof AssistantChat>> = {}) {
  return render(
    <LangProvider initialLang="ru" initialSource="saved">
      <AssistantChat initialTurns={[]} {...props} />
    </LangProvider>,
  );
}

describe("Стартовый экран OKI, выбор аккаунта и режим одного окна", () => {
  it("на стартовом экране не дублирует надпись OKI сверху и ставит поле ввода по центру", () => {
    renderChat({ plan: "demo", admin: false });
    expect(screen.getByRole("heading", { name: "Привет, я OKI" })).toBeVisible();
    // Статус подписки сверху остался, а повторное «OKI» скрыто
    expect(screen.getByTestId("oki-chat-subscription")).toHaveTextContent("Подписка не оплачена");
    expect(screen.queryByTestId("oki-chat-header-brand")).not.toBeInTheDocument();
    // Поле ввода находится внутри центрального стартового блока, а не прибито к низу
    const composer = screen.getByTestId("assistant-composer");
    expect(composer).toHaveAttribute("data-dock", "center");
    expect(screen.getByTestId("assistant-focused-start")).toContainElement(composer);
  });

  it("в открытом диалоге показывает OKI в шапке и поле ввода снизу без подложки и тени", () => {
    renderChat({
      initialTurns: [{ id: "t1", at: 1, user: "Привет", answer: { kind: "text", text: "Привет!" } }],
    });
    expect(screen.getByTestId("oki-chat-header-brand")).toBeVisible();
    const composer = screen.getByTestId("assistant-composer");
    expect(composer).toHaveAttribute("data-dock", "bottom");
    expect(composer.className).toContain("bg-transparent");
    expect(composer.className).not.toContain("chat-surface");
    expect(composer.className).not.toContain("shadow-");
  });

  it("«Разобрать аккаунт» открывает выбор: текущий подключённый аккаунт или добавить новый", async () => {
    requestAnalysis.mockResolvedValue({ state: "pending", accountId: "ig-1" });
    renderChat({
      socialAccounts: [{ id: "ig-1", platform: "instagram", username: "alex.sergeev_live" }],
    });
    fireEvent.click(screen.getByRole("button", { name: "Разобрать аккаунт" }));
    expect(screen.getByTestId("oki-account-choice")).toBeVisible();
    const existing = screen.getByTestId("oki-pick-existing-account");
    expect(existing).toHaveTextContent("@alex.sergeev_live");
    const addNew = screen.getByTestId("oki-add-new-account");
    expect(addNew).toHaveTextContent("Добавить новый аккаунт");
    // Можно открыть форму добавления нового аккаунта прямо в чате
    fireEvent.click(addNew);
    expect(screen.getByTestId("oki-add-account-form")).toBeVisible();
    // Выбор текущего запускает разбор именно его
    fireEvent.click(existing);
    expect(await screen.findByText(/Проверяю выбранный аккаунт|Разбор ещё идёт/)).toBeVisible();
    expect(requestAnalysis).toHaveBeenCalledWith({ data: expect.objectContaining({ accountId: "ig-1", action: "start" }) });
  });

  it("режим одного окна: «Посмотреть подписки» не уводит в другую вкладку и скрывает нижние кнопки действий", async () => {
    requestAnalysis.mockResolvedValue({ state: "unavailable", reason: "subscription", accountId: "ig-1" });
    const onOpenSection = vi.fn();
    renderChat({
      onOpenSection,
      socialAccounts: [{ id: "ig-1", platform: "instagram", username: "alex.sergeev_live" }],
    });
    fireEvent.click(screen.getByRole("button", { name: "Разобрать аккаунт" }));
    fireEvent.click(screen.getByTestId("oki-pick-existing-account"));
    expect(await screen.findByText(/Для разбора аккаунта нужна подписка/)).toBeVisible();
    // Пока подписка закрыта, чипы следующих шагов видны
    expect(screen.getByTestId("oki-next-steps")).toBeVisible();
    // Нажимаем «Посмотреть подписки» - открывается прямо в чате, вкладка не меняется, нижние кнопки скрыты
    fireEvent.click(screen.getByRole("button", { name: "Посмотреть подписки" }));
    expect(onOpenSection).not.toHaveBeenCalled();
    expect(screen.getByTestId("oki-inline-subscription")).toBeVisible();
    expect(screen.queryByTestId("oki-next-steps")).not.toBeInTheDocument();
  });
});
