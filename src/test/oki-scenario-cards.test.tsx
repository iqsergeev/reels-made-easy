import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const askCabinetHelpMock = vi.fn(async (..._args: unknown[]) => ({ ok: true, answer: { kind: "text", text: "Принял, готовлю результат." } }));

vi.mock("@/lib/cabinet-help.functions", () => ({ askCabinetHelp: (...args: unknown[]) => askCabinetHelpMock(...args) }));
vi.mock("@/lib/oki-voice-help-client", () => ({ askCabinetHelpMaybeVoice: (...args: unknown[]) => askCabinetHelpMock(...args) }));
vi.mock("@/lib/chat-proactive.functions", () => ({ getChatProactiveState: vi.fn(async () => null) }));
vi.mock("@/lib/onboarding-chat.functions", () => ({ getChatHelpTurns: vi.fn(async () => ({ ok: true, helpTurns: [] })) }));
vi.mock("@/lib/oki-voice.functions", () => ({ getOkiVoiceStatus: vi.fn(async () => ({ available: false })), transcribeOkiSpeech: vi.fn() }));
vi.mock("@/lib/account-analysis.functions", () => ({
  requestChatAccountAnalysis: vi.fn(),
  saveChatAccountAnalysisTurn: vi.fn(async () => ({ ok: true })),
}));

import {
  OKI_SCENARIO_CARDS,
  OKI_SCENARIO_CATEGORIES,
  filterScenarioCards,
  formatScenarioAnswersBrief,
} from "@/lib/oki-scenario-cards";
import { AssistantChat } from "@/components/cabinet/AssistantChat";
import { LangProvider } from "@/lib/i18n";

afterEach(() => {
  cleanup();
  askCabinetHelpMock.mockClear();
  window.localStorage.clear();
});

describe("Карточки-сценарии нового чата OKI", () => {
  it("все 12 карточек соблюдают правила текстов xReels: на «ты», короткое тире, без запрещённых слов", () => {
    expect(OKI_SCENARIO_CARDS).toHaveLength(12);
    expect(OKI_SCENARIO_CATEGORIES.map((c) => c.id)).toEqual(["all", "video", "content", "growth"]);

    for (const card of OKI_SCENARIO_CARDS) {
      const texts = [
        card.title,
        card.subtitle,
        card.starterPrompt,
        card.introReply,
        card.resultSummary,
        ...card.steps.flatMap((s) => [s.question, s.customPlaceholder ?? "", ...s.options.flatMap((o) => [o.label, o.hint ?? ""])]),
      ].join(" ");

      expect(texts).not.toMatch(/[—–]/);
      expect(texts).not.toMatch(/Virale|Zernio|тариф|Цех|вы/i);
      expect(card.steps.length).toBeGreaterThanOrEqual(3);
      expect(card.steps.length).toBeLessThanOrEqual(4);
      expect(card.starterPrompt.length).toBeGreaterThan(15);
    }

    expect(filterScenarioCards("video")).toHaveLength(5);
    expect(filterScenarioCards("content")).toHaveLength(4);
    expect(filterScenarioCards("growth")).toHaveLength(3);
  });

  it("собирает структурированный бриф по ответам пользователя", () => {
    const card = OKI_SCENARIO_CARDS[0]!;
    const brief = formatScenarioAnswersBrief(
      card,
      { topic: "Боль аудитории", backing: "Загружу своё видео" },
      "Аудитория 25-44",
    );
    expect(brief).toContain("Сценарий: Видео с подложкой");
    expect(brief).toContain("Боль аудитории");
    expect(brief).toContain("Пропущено");
    expect(brief).toContain("Дополнительно: Аудитория 25-44");
    expect(brief).not.toMatch(/[—–]/);
  });

  it("в новом чате OKI показывает 2 карточки «Возможности xReels» и ведёт пошагово после клика", async () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AssistantChat initialTurns={[]} />
      </LangProvider>,
    );

    expect(screen.getByTestId("oki-scenario-cards")).toBeVisible();
    expect(screen.queryByTestId("assistant-start-chips")).not.toBeInTheDocument();
    // Карточка: название, описание и счётчик шагов, без картинки
    const first = screen.getByTestId("oki-scenario-card-backing-video");
    expect(first.querySelector('[data-testid="oki-scenario-card-title"]')).toHaveTextContent("Видео с подложкой");
    expect(first.querySelector('[data-testid="oki-scenario-card-subtitle"]')).toHaveTextContent("Готовый Reels: фоновое видео, хук и описание");
    // Бейдж «4 шага» убран с обеих карточек
    expect(first.querySelector('[data-testid="oki-scenario-card-steps"]')).toBeNull();
    expect(first).not.toHaveTextContent("4 шага");
    // «Яппинг»: без бейджа «4 шага», с красной точкой прямого эфира и новым описанием
    const yapping = screen.getByTestId("oki-scenario-card-yapping");
    expect(yapping.querySelector('[data-testid="oki-scenario-card-steps"]')).toBeNull();
    expect(yapping).not.toHaveTextContent("4 шага");
    const live = yapping.querySelector('[data-testid="oki-scenario-card-live"]');
    expect(live).not.toBeNull();
    // Красная точка стоит в одной строке с заголовком «Яппинг», сразу справа от него
    const yappingTitle = yapping.querySelector('[data-testid="oki-scenario-card-title"]');
    expect(live?.parentElement).toBe(yappingTitle?.parentElement);
    expect(live?.parentElement?.className).toContain("items-center");
    expect(yappingTitle?.nextElementSibling).toBe(live);
    expect(live?.querySelector(".bg-red-500")).not.toBeNull();
    expect(live?.querySelector(".bg-red-500")?.className).toContain("animate-ping");
    expect(yapping.querySelector('[data-testid="oki-scenario-card-subtitle"]')).toHaveTextContent(
      "Ежедневные разговорные сценарии. Простой онлайн суфлер.",
    );
    expect(screen.queryByTestId("oki-scenario-card-hooks-30")).not.toBeInTheDocument();
    expect(screen.getByTestId("oki-scenario-heading")).toHaveTextContent("Возможности xReels");
    expect(screen.queryByTestId("oki-scenario-categories")).not.toBeInTheDocument();
    expect(first.querySelector("img")).toBeNull();
    // Анимация при наведении и призыв «Начать» со стрелкой
    expect(first.className).toContain("group");
    expect(first.className).toContain("hover:-translate-y-0.5");
    expect(first.className).toContain("bg-zinc-100");
    expect(first.className).toContain("text-zinc-950");
    expect(first.className).toContain("active:scale-[0.99]");
    const cta = first.querySelector('[data-testid="oki-scenario-card-cta"]');
    expect(cta).not.toBeNull();
    expect(cta).toHaveTextContent("Начать");
    const ctaArrow = cta?.querySelector("svg");
    expect(ctaArrow).not.toBeNull();
    expect(ctaArrow?.getAttribute("class") ?? "").toContain("group-hover:translate-x-0.5");
    // На старте только 2 карточки показывают призыв «Начать» и остаются без картинок
    const allCards = screen.getByTestId("oki-scenario-grid").querySelectorAll("button");
    expect(allCards).toHaveLength(2);
    for (const btn of allCards) {
      expect(btn.querySelector("img")).toBeNull();
      expect(btn.querySelector('[data-testid="oki-scenario-card-cta"]')).toHaveTextContent("Начать");
    }
    // Верхняя полоска OKI убрана: нет капсулы OKI и статуса подписки
    expect(screen.queryByTestId("assistant-header")).not.toBeInTheDocument();
    expect(screen.queryByTestId("assistant-pill")).not.toBeInTheDocument();
    expect(screen.queryByTestId("oki-chat-subscription")).not.toBeInTheDocument();
    const textarea = screen.getByRole("textbox");
    expect(textarea).toHaveAttribute("rows", "2");


    // Клик по карточке «Видео с подложкой» сразу открывает Шаг 1 (загрузка подложек) БЕЗ 4-вопросного брифа
    fireEvent.click(screen.getByTestId("oki-scenario-card-backing-video"));
    expect(screen.getByTestId("oki-turn-scenario-badge")).toHaveTextContent("Сценарий · Видео с подложкой");
    expect(screen.getByTestId("oki-overlay-funnel-step-1")).toBeVisible();
    expect(screen.getByTestId("overlay-funnel-dropzone")).toBeVisible();
    expect(screen.queryByTestId("oki-scenario-flow")).not.toBeInTheDocument();
    expect(screen.queryByText(/Вопрос 1 из 4/i)).not.toBeInTheDocument();
    expect(screen.queryByTestId("oki-next-steps")).not.toBeInTheDocument();

    // Поле ввода в активном чате компактнее (max-w-[600px], не 760px)
    const composerInner = screen.getByTestId("assistant-composer-inner");
    expect(composerInner.className).toContain("max-w-[600px]");
    expect(composerInner.className).not.toContain("max-w-[760px]");
    expect(screen.queryByRole("button", { name: "Сделать ещё вариант" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Сделать карусель" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Подключить аккаунт" })).not.toBeInTheDocument();
  });
});
