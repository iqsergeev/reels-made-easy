import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/lib/cabinet-help.functions", () => ({ askCabinetHelp: vi.fn(async () => ({ ok: true, answer: { kind: "text", text: "Готово." } })) }));
vi.mock("@/lib/oki-voice-help-client", () => ({ askCabinetHelpMaybeVoice: vi.fn(async () => ({ ok: true, answer: { kind: "text", text: "Готово." } })) }));
vi.mock("@/lib/chat-proactive.functions", () => ({ getChatProactiveState: vi.fn(async () => null) }));
vi.mock("@/lib/onboarding-chat.functions", () => ({ getChatHelpTurns: vi.fn(async () => ({ ok: true, helpTurns: [] })) }));
vi.mock("@/lib/oki-voice.functions", () => ({ getOkiVoiceStatus: vi.fn(async () => ({ available: false })), transcribeOkiSpeech: vi.fn() }));
vi.mock("@/lib/account-analysis.functions", () => ({
  requestChatAccountAnalysis: vi.fn(),
  saveChatAccountAnalysisTurn: vi.fn(async () => ({ ok: true })),
}));

import { AssistantChat } from "@/components/cabinet/AssistantChat";
import { CabinetSidebar } from "@/components/cabinet/CabinetSidebar";
import { LangProvider } from "@/lib/i18n";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe("Чат OKI без верхней полоски и с компактным полем ввода", () => {
  it("в мобильной шапке чата OKI оставляет только стеклянную кнопку меню без капсулы OKI и статуса подписки", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <CabinetSidebar
          items={[]}
          okiChatHeader={{ subscriptionLabel: "Подписка не оплачена" }}
          onNewChat={() => {}}
        />
      </LangProvider>,
    );

    const mobileHeader = screen.getByTestId("cabinet-mobile-header");
    expect(mobileHeader).toHaveAttribute("data-oki-chat", "true");
    expect(mobileHeader.className).toContain("absolute");
    expect(mobileHeader.className).toContain("pointer-events-none");
    expect(screen.queryByTestId("oki-chat-header")).not.toBeInTheDocument();
    expect(screen.queryByTestId("oki-chat-subscription")).not.toBeInTheDocument();
    expect(screen.queryByText("Подписка не оплачена")).not.toBeInTheDocument();

    const menuBtn = screen.getByTestId("drawer-open");
    expect(menuBtn.className).toContain("cabinet-glass");
    expect(menuBtn.className).toContain("cabinet-glass-circle");
    expect(menuBtn.className).toContain("pointer-events-auto");

    // Кнопка меню продолжает открывать боковую шторку
    fireEvent.click(menuBtn);
    expect(screen.getByTestId("cabinet-drawer")).toBeVisible();
  });

  it("в активном чате OKI убирает верхнюю капсулу и делает нижнее поле ввода ниже по высоте", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AssistantChat
          plan="demo"
          initialTurns={[
            {
              id: "t1",
              at: Date.now(),
              user: "Помоги собрать контент",
              answer: { kind: "text", text: "Ответь на 4 вопроса, и соберём сценарий." },
            },
          ]}
        />
      </LangProvider>,
    );

    expect(screen.queryByTestId("assistant-header")).not.toBeInTheDocument();
    expect(screen.queryByTestId("assistant-pill")).not.toBeInTheDocument();
    expect(screen.queryByTestId("oki-chat-subscription")).not.toBeInTheDocument();

    const form = screen.getByTestId("assistant-composer").querySelector("form");
    expect(form).not.toBeNull();
    expect(form?.className).toContain("min-h-[42px]");
    expect(form?.className).not.toContain("min-h-[52px]");

    // Плюс, микрофон и кнопка отправки на месте и компактного размера
    expect(screen.getByTestId("assistant-plus").className).toContain("!size-9");
    expect(screen.getByTestId("chat-mic").className).toContain("!size-9");
    expect(screen.getByTestId("assistant-send").className).toContain("size-9");
  });

  it("на стартовом экране OKI также нет верхней капсулы и стартовое поле ввода уменьшено", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AssistantChat plan="demo" initialTurns={[]} />
      </LangProvider>,
    );

    expect(screen.queryByTestId("assistant-header")).not.toBeInTheDocument();
    expect(screen.queryByTestId("oki-chat-subscription")).not.toBeInTheDocument();

    const startForm = screen.getByTestId("assistant-start-form");
    expect(startForm.className).toContain("min-h-[56px]");
    expect(screen.getByTestId("assistant-start-plus").className).toContain("!size-9");
    expect(screen.getByTestId("chat-mic").className).toContain("!size-9");
    expect(screen.getByTestId("assistant-send").className).toContain("size-9");
  });
});
