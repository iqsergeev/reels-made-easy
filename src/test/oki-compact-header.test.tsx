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
import { shouldShowCompactOkiHeader } from "@/lib/oki-compact-header";
import { LangProvider } from "@/lib/i18n";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe("shouldShowCompactOkiHeader", () => {
  it("скрыта в самом начале прокрутки нового чата", () => {
    expect(shouldShowCompactOkiHeader({ scrollTop: 0, heroBottomInViewport: 92 })).toBe(false);
    expect(shouldShowCompactOkiHeader({ scrollTop: 0, heroBottomInViewport: null })).toBe(false);
    expect(shouldShowCompactOkiHeader({ scrollTop: 0, heroBottomInViewport: 92, focusedStart: true })).toBe(false);
  });

  it("появляется на стартовом экране, когда заголовок ушёл к верхнему краю экрана", () => {
    expect(shouldShowCompactOkiHeader({ scrollTop: 40, heroBottomInViewport: 52 })).toBe(false);
    expect(shouldShowCompactOkiHeader({ scrollTop: 80, heroBottomInViewport: 18 })).toBe(true);
    expect(shouldShowCompactOkiHeader({ scrollTop: 180, heroBottomInViewport: -60 })).toBe(true);
  });

  it("использует порог scrollTop, если геометрия ещё не рассчитана", () => {
    expect(shouldShowCompactOkiHeader({ scrollTop: 30, heroBottomInViewport: null })).toBe(false);
    expect(shouldShowCompactOkiHeader({ scrollTop: 56, heroBottomInViewport: null })).toBe(true);
  });

  it("всегда видна в начатом диалоге (focusedStart === false)", () => {
    expect(shouldShowCompactOkiHeader({ scrollTop: 0, focusedStart: false })).toBe(true);
    expect(shouldShowCompactOkiHeader({ scrollTop: 240, focusedStart: false })).toBe(true);
  });
});

describe("Компактная шапка OKI во всех чатах", () => {
  it("на старте нового чата скрыта, при прокрутке вниз показывает однострочную капсулу OKI и прячет её при возврате наверх", async () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AssistantChat plan="demo" admin={false} legacyProductionAccess={false} initialTurns={[]} />
      </LangProvider>,
    );

    const feed = await screen.findByTestId("assistant-feed");
    const hero = screen.getByRole("heading", { name: "Привет, я OKI" });
    const compactHeader = screen.getByTestId("oki-compact-scroll-header");
    const compactPill = screen.getByTestId("oki-compact-scroll-pill");

    // В начале прокрутки компактная шапка скрыта
    expect(compactHeader).toHaveAttribute("data-visible", "false");
    expect(compactHeader).toHaveAttribute("aria-hidden", "true");
    expect(compactPill).toHaveTextContent("OKI");
    expect(compactPill.className).toContain("cabinet-glass");
    expect(compactPill.className).toContain("cabinet-glass-pill");
    expect(compactPill.className).toContain("whitespace-nowrap");
    expect(compactHeader.className).toContain("px-16");
    expect(compactHeader.className).toContain("z-30");
    expect(compactHeader.className).toContain("absolute");
    expect(compactHeader.className).toContain("bg-transparent");
    expect(compactHeader.className).toContain("pointer-events-none");
    expect(compactHeader.className).not.toContain("bg-background");
    expect(compactHeader.className).not.toContain("border-b");
    expect(screen.getByTestId("oki-compact-header-face")).toBeInTheDocument();

    // Прокручиваем ленту вниз
    Object.defineProperty(feed, "scrollTop", { value: 120, writable: true, configurable: true });
    feed.getBoundingClientRect = () => ({ top: 0, height: 700, bottom: 700, left: 0, right: 390, width: 390, x: 0, y: 0, toJSON: () => {} });
    hero.getBoundingClientRect = () => ({ top: -40, height: 48, bottom: 8, left: 40, right: 350, width: 310, x: 40, y: -40, toJSON: () => {} });

    fireEvent.scroll(feed);

    expect(compactHeader).toHaveAttribute("data-visible", "true");
    expect(compactHeader.className).toContain("absolute");
    expect(compactHeader.className).toContain("bg-transparent");
    expect(compactHeader.className).not.toContain("bg-background");
    expect(compactHeader.className).not.toContain("border-b");
    expect(compactHeader).toHaveAttribute("aria-hidden", "false");
    expect(compactPill).toHaveAttribute("tabindex", "0");

    // Нажатие на капсулу прокручивает ленту наверх
    const scrollTo = vi.fn();
    feed.scrollTo = scrollTo;
    fireEvent.click(compactPill);
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });

    // Возврат к началу прокрутки скрывает компактную шапку и возвращает приветствие
    feed.scrollTop = 0;
    hero.getBoundingClientRect = () => ({ top: 48, height: 48, bottom: 96, left: 40, right: 350, width: 310, x: 40, y: 48, toJSON: () => {} });
    fireEvent.scroll(feed);

    expect(compactHeader).toHaveAttribute("data-visible", "false");
    expect(compactHeader).toHaveAttribute("aria-hidden", "true");
  });

  it("всегда отображается в начатом диалоге с сообщениями без верхней полосы и с отступом под капсулу", async () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AssistantChat
          plan="demo"
          initialTurns={[
            {
              id: "t1",
              at: Date.now(),
              user: "Собери видео с подложкой и хуком для Reels",
              answer: {
                kind: "text",
                text: "Отлично, соберём Reels с подложкой. Ответь на 4 коротких вопроса, и я подготовлю хук, текст на экран и запуск сборки.",
              },
            },
          ]}
        />
      </LangProvider>,
    );

    const feed = await screen.findByTestId("assistant-feed");
    const compactHeader = screen.getByTestId("oki-compact-scroll-header");
    const compactPill = screen.getByTestId("oki-compact-scroll-pill");

    expect(compactHeader).toHaveAttribute("data-visible", "true");
    expect(compactHeader).toHaveAttribute("aria-hidden", "false");
    expect(compactHeader.className).toContain("px-16");
    expect(compactHeader.className).toContain("bg-transparent");
    expect(compactHeader.className).not.toContain("bg-background");
    expect(compactHeader.className).not.toContain("border-b");
    expect(compactPill).toHaveTextContent("OKI");
    expect(compactPill).toHaveAttribute("tabindex", "0");
    expect(compactPill.className).toContain("cabinet-glass");
    expect(compactPill.className).toContain("cabinet-glass-pill");
    expect(compactPill.className).toContain("whitespace-nowrap");
    expect(screen.getByTestId("oki-compact-header-face")).toBeInTheDocument();

    // Лента сообщений имеет верхний отступ, чтобы сообщения не перекрывались капсулой и кнопкой меню
    expect(feed.className).toContain("pt-[calc(env(safe-area-inset-top,0px)+3.75rem)]");
    expect(feed.className).toContain("lg:pt-[3.75rem]");

    // Нажатие на капсулу прокручивает диалог наверх
    const scrollTo = vi.fn();
    feed.scrollTo = scrollTo;
    fireEvent.click(compactPill);
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });
  });
});
