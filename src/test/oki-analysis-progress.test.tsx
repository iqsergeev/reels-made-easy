import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const ask = vi.fn();
const startConversation = vi.fn();
vi.mock("@/lib/oki-new-chat", () => ({ startOkiConversation: () => startConversation() }));
const requestAnalysis = vi.fn();
const saveAnalysis = vi.fn();
vi.mock("@/lib/account-analysis.functions", () => ({
  requestChatAccountAnalysis: (args: unknown) => requestAnalysis(args),
  saveChatAccountAnalysis: (args: unknown) => saveAnalysis(args),
}));
vi.mock("@/lib/cabinet-help.functions", () => ({ askCabinetHelp: (a: unknown) => ask(a) }));
vi.mock("@/lib/oki-voice-help-client", () => ({
  askCabinetHelpMaybeVoice: (a: {
    question: string;
    context: unknown;
    turn?: unknown;
    voice?: boolean;
  }) => ask({ data: { question: a.question, context: a.context, turn: a.turn, voice: a.voice } }),
}));
const proactive = vi.fn(async () => null as unknown);
vi.mock("@/lib/chat-proactive.functions", () => ({ getChatProactiveState: () => proactive() }));
vi.mock("@/lib/onboarding-chat.functions", () => ({
  getChatHelpTurns: vi.fn(async () => ({ ok: true, helpTurns: [] })),
}));

const voiceStatus = vi.fn(async () => ({ available: false }));
import { AssistantChat, type AssistantTurn } from "@/components/cabinet/AssistantChat";
import { LangProvider } from "@/lib/i18n";
import { chatAnalysisAnswer } from "@/lib/chat-account-analysis";
import { okiChatSuggestionChips } from "@/lib/oki-next-steps";
import { newcomerForkText } from "@/lib/oki-dec20-funnel";
import {
  alreadyAnalyzedText,
  explicitAnalysisHandle,
  stripAnalysisLabels,
} from "@/lib/oki-analysis-display";

afterEach(() => {
  cleanup();
  ask.mockReset();
  requestAnalysis.mockReset();
  saveAnalysis.mockReset();
  window.localStorage.clear();
});

const summary =
  "Разбор @alex.sergeev_live\nРоликов в разборе: 100 · Просмотров: 57 905\nЧто заходит: Факт: Лидер получил 4523 просмотра.\nЧто попробовать: **Факт:** Похожая история получила 178 просмотров.";

function show(initialTurns: AssistantTurn[] = []) {
  return render(
    <LangProvider initialLang="ru" initialSource="saved">
      <AssistantChat
        plan="active"
        admin
        initialTurns={initialTurns}
        socialAccounts={[{ id: "ig-1", platform: "instagram", username: "alex.sergeev_live" }]}
      />
    </LangProvider>,
  );
}
function sendText(value: string) {
  fireEvent.change(screen.getByTestId("assistant-input"), { target: { value } });
  fireEvent.click(screen.getByTestId("assistant-send"));
}

describe("Разбор аккаунта в OKI: ход, ошибки и следующие шаги", () => {
  it("убирает служебные пометки и сохраняет обычный текст", () => {
    const answer = chatAnalysisAnswer(summary, "ru");
    expect(answer.text).not.toContain("Факт");
    expect(answer.text).toContain("Что заходит: Лидер получил 4523 просмотра.");
    expect(answer.text).toContain("Что попробовать: Похожая история получила 178 просмотров.");
    expect(stripAnalysisLabels("- Факт: Первый\n- Факт: Второй")).toBe("- Первый\n- Второй");
    expect(stripAnalysisLabels("Интересный факт о роликах.")).toBe("Интересный факт о роликах.");
    expect(explicitAnalysisHandle("Разбери @alex.sergeev_live")).toBe("alex.sergeev_live");
  });

  it("не предлагает анализ повторно ни под первым ответом, ни после разбора", () => {
    const ctx = { socials: 1, hasInstagram: true, paid: true };
    expect(
      okiChatSuggestionChips("ru", "Что делать?", {
        ...ctx,
        lastAnswer: newcomerForkText("ru", true),
      }),
    ).toEqual([]);

    const after = okiChatSuggestionChips("ru", "Разбери @alex.sergeev_live", {
      ...ctx,
      lastAnswer: chatAnalysisAnswer(summary, "ru").text,
    });
    expect(after.map((c) => c.id)).toEqual(["script", "plan", "carousel"]);
    expect(after[0]!.prompt).toContain("@alex.sergeev_live");

    const later = okiChatSuggestionChips("ru", "Привет", {
      ...ctx,
      lastAnswer: "Хорошо. [[oki-next:audit,carousel]]",
      analyzed: true,
      analyzedHandle: "alex.sergeev_live",
    });
    expect(later.some((c) => c.id === "audit")).toBe(false);
    expect(later.some((c) => c.id === "script")).toBe(true);

    const next = okiChatSuggestionChips("ru", "Что делать?", {
      ...ctx,
      lastAnswer: alreadyAnalyzedText("ru", "alex.sergeev_live"),
      analyzed: true,
    });
    expect(next.map((c) => c.id)).toEqual(["script", "plan", "carousel"]);

    const fresh = okiChatSuggestionChips("ru", "Хочу начать", {
      ...ctx,
      lastAnswer: "Можно начать с нескольких идей",
    });
    expect(fresh.some((c) => c.id === "audit")).toBe(true);
  });

  it("показывает этапы и таймер, а затем очищенный результат", async () => {
    let finish!: (v: unknown) => void;
    requestAnalysis
      .mockResolvedValueOnce({
        state: "pending",
        accountId: "ig-1",
        startedAt: null,
        stage: "writing",
      })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      );
    show();
    sendText("Разбери @alex.sergeev_live");
    const progress = await screen.findByTestId("oki-analysis-progress");
    await waitFor(() =>
      expect(progress.querySelector('[aria-current="step"]')).toHaveTextContent(
        "Разбираю контент и готовлю выводы",
      ),
    );
    expect(progress.querySelector('[role="timer"]')).toHaveTextContent("0:00");

    await act(async () =>
      finish({ state: "ready", accountId: "ig-1", analyzedAt: "2027-01-02T01:52:52Z", summary }),
    );
    await waitFor(() => expect(screen.queryByTestId("oki-analysis-progress")).toBeNull());
    const feed = screen.getByTestId("assistant-feed");
    await waitFor(() => expect(feed).toHaveTextContent("Лидер получил 4523 просмотра."));
    expect(feed.textContent).not.toContain("Факт:");
    expect(screen.queryByRole("button", { name: "Разобрать аккаунт" })).toBeNull();
    expect(
      await screen.findByRole("button", { name: "Написать сценарий ролика по разбору" }),
    ).toBeVisible();
  });

  it("при ошибке показывает понятное сообщение и повторяет разбор в том же ходе", async () => {
    requestAnalysis
      .mockResolvedValueOnce({ state: "failed", accountId: "ig-1", reason: "provider" })
      .mockResolvedValueOnce({ state: "ready", accountId: "ig-1", analyzedAt: null, summary });
    show();
    sendText("Разбери @alex.sergeev_live");
    expect(
      await screen.findByText(/Не получилось загрузить ролики и статистику аккаунта/),
    ).toBeVisible();
    expect(screen.queryByTestId("oki-analysis-progress")).toBeNull();
    fireEvent.click(screen.getByTestId("oki-analysis-retry"));
    await waitFor(() =>
      expect(screen.getByTestId("assistant-feed")).toHaveTextContent(
        "Лидер получил 4523 просмотра.",
      ),
    );
    expect(screen.getAllByTestId("assistant-turn")).toHaveLength(1);
    expect(requestAnalysis.mock.calls.map(([a]) => a.data.action)).toEqual(["start", "start"]);
  });

  it("очищает старый сохранённый разбор при отображении", async () => {
    show([
      {
        id: "analysis-1798854744949-l7g61h",
        at: Date.now(),
        user: "Разбери @alex.sergeev_live",
        answer: {
          kind: "text",
          text: summary + "\n\nДальше можно придумать Reels про твой продукт.",
          cta: "product_reel",
        },
      },
    ]);
    await waitFor(() =>
      expect(screen.getByTestId("assistant-feed")).toHaveTextContent(
        "Лидер получил 4523 просмотра.",
      ),
    );
    expect(screen.getByTestId("assistant-feed").textContent).not.toContain("Факт:");
    expect(screen.queryByRole("button", { name: "Разобрать аккаунт" })).toBeNull();
  });
});
