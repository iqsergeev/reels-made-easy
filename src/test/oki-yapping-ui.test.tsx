import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const yappingReply = [
  "3 варианта первой фразы:",
  "1. Половина советов в моей нише звучит умно, но на деле только сливает время.",
  "2. Если ты всё ещё делаешь «как принято», не удивляйся, почему результата нет.",
  "3. Сейчас скажу вещь, за которую в нашей нише обычно спорят в комментариях.",
  "",
  "Текст для телесуфлёра (60 секунд, дерзко и с иронией):",
  "Все любят повторять одну и ту же красивую схему... звучит солидно, да? Только в жизни она почти не работает.",
  "В следующем ролике разберу вторую часть схемы на живом примере... жми подписку на продолжение.",
].join("\n");

const ask = vi.fn(async (_arg: unknown) => ({
  ok: true,
  intent: "help" as const,
  answer: { kind: "text" as const, text: yappingReply },
}));

vi.mock("@/lib/cabinet-help.functions", () => ({ askCabinetHelp: (a: unknown) => ask(a) }));
vi.mock("@/lib/oki-voice-help-client", () => ({
  askCabinetHelpMaybeVoice: (a: { question: string; context: unknown; turn?: unknown; voice?: boolean }) =>
    ask({ data: { question: a.question, context: a.context, turn: a.turn, voice: a.voice } }),
}));
vi.mock("@/lib/chat-proactive.functions", () => ({ getChatProactiveState: async () => null }));
vi.mock("@/lib/onboarding-chat.functions", () => ({ getChatHelpTurns: vi.fn(async () => ({ ok: true, helpTurns: [] })) }));
vi.mock("@/lib/oki-text-mode.functions", () => ({ getOkiTextMode: async () => "openai-smart" }));
vi.mock("@/lib/mcp-status.functions", () => ({
  getMcpStatus: async () => ({ ok: true, connected: false, lastUsedAt: null, client: null, keys: 0, reachable: null, clients: {} }),
}));
vi.mock("@/lib/oki-voice.functions", () => ({ getOkiVoiceStatus: async () => ({ available: false }), transcribeOkiSpeech: vi.fn() }));
vi.mock("@/lib/account-analysis.functions", () => ({
  requestChatAccountAnalysis: vi.fn(),
  saveChatAccountAnalysis: vi.fn(),
}));
vi.mock("@/lib/oki-new-chat", () => ({ startOkiConversation: vi.fn() }));

import { AssistantChat, type AssistantTurn } from "@/components/cabinet/AssistantChat";
import { LangProvider } from "@/lib/i18n";
import { combineOpeningAndScript, parseYappingTeleprompterReply } from "@/lib/teleprompter";

afterEach(() => {
  cleanup();
  ask.mockClear();
  window.localStorage.clear();
});

describe("Парсер ответа Яппинга для телесуфлёра", () => {
  it("извлекает 3 варианта первой фразы и основной текст для телесуфлёра", () => {
    const parsed = parseYappingTeleprompterReply(yappingReply);
    expect(parsed.openings).toEqual([
      "Половина советов в моей нише звучит умно, но на деле только сливает время.",
      "Если ты всё ещё делаешь «как принято», не удивляйся, почему результата нет.",
      "Сейчас скажу вещь, за которую в нашей нише обычно спорят в комментариях.",
    ]);
    expect(parsed.script).toContain("Все любят повторять одну и ту же красивую схему...");
    expect(parsed.script).not.toContain("3 варианта первой фразы");
  });

  it("понимает markdown-заголовки, буллиты и обратный порядок блоков", () => {
    const mdReply = [
      "### Текст для телесуфлёра:",
      "**Первая мысль** без воды... пауза.",
      "Вторая мысль для финала.",
      "",
      "**Варианты первой фразы:**",
      "- «Первый заход»",
      "- «Второй заход»",
      "- «Третий заход»",
    ].join("\n");

    const parsed = parseYappingTeleprompterReply(mdReply);
    expect(parsed.openings).toEqual(["Первый заход", "Второй заход", "Третий заход"]);
    expect(parsed.script).toBe("Первая мысль без воды... пауза.\nВторая мысль для финала.");
    expect(combineOpeningAndScript(parsed.script, parsed.openings[1])).toBe(
      "Второй заход\nПервая мысль без воды... пауза.\nВторая мысль для финала.",
    );
  });

  it("при ответе без заголовков отдаёт весь текст в телесуфлёр без пустого списка фраз", () => {
    const plain = "Короткий монолог без заголовков... для чтения с экрана.";
    const parsed = parseYappingTeleprompterReply(plain);
    expect(parsed.openings).toEqual([]);
    expect(parsed.script).toBe(plain);
  });
});

describe("UI чата OKI: завершение сценария «Яппинг» и оверлей телесуфлёра", () => {
  it("показывает кнопку «Открыть телесуфлёр», открывает оверлей с выбором первой фразы и не теряет переписку при закрытии кнопкой и кликом вне окна", async () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AssistantChat initialTurns={[]} />
      </LangProvider>,
    );

    fireEvent.click(screen.getByTestId("oki-scenario-card-yapping"));
    fireEvent.click(screen.getByTestId("oki-scenario-option-hot-take"));
    fireEvent.click(screen.getByTestId("oki-scenario-option-60s"));
    fireEvent.click(screen.getByTestId("oki-scenario-option-irony"));
    fireEvent.click(screen.getByTestId("oki-scenario-option-series"));
    fireEvent.click(screen.getByTestId("oki-scenario-submit"));

    await waitFor(() => {
      expect(ask).toHaveBeenCalledTimes(1);
    });

    const sentQuestion = (ask.mock.calls[0]?.[0] as { data?: { question?: string } })?.data?.question ?? "";
    expect(sentQuestion).toContain("Сценарий: Яппинг");
    expect(sentQuestion).toContain("Спорная мысль по моей нише");
    expect(sentQuestion).toContain("60 секунд (глубокий разбор)");
    expect(sentQuestion).toContain("Дерзко и с иронией");
    expect(sentQuestion).toContain("Подписка на продолжение");

    await waitFor(
      () => {
        expect(document.body.textContent).toContain("3 варианта первой фразы");
      },
      { timeout: 5000 },
    );
    expect(document.body.textContent).toContain("Текст для телесуфлёра");

    expect(screen.queryByTestId("oki-next-steps")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Сделать ещё вариант" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Сделать карусель" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Подключить аккаунт" })).not.toBeInTheDocument();

    const turnsBefore = screen.getAllByTestId("assistant-turn").length;
    expect(turnsBefore).toBeGreaterThanOrEqual(1);

    // Кнопка «Открыть телесуфлёр» есть под ответом сценария «Яппинг»
    const openBtn = screen.getByTestId("open-teleprompter");
    expect(openBtn).toHaveTextContent("Открыть телесуфлёр");

    // Открытие оверлея
    fireEvent.click(openBtn);
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByTestId("speech-reader")).toBeInTheDocument();
    expect(within(dialog).getByTestId("teleprompter-openings")).toBeInTheDocument();
    expect(within(dialog).getByTestId("speech-current")).toHaveTextContent("Половина советов в моей нише");
    expect(within(dialog).getByTestId("speech-reader")).toHaveTextContent("Все любят повторять одну и ту же");

    // Выбор второго варианта первой фразы обновляет текст в телесуфлёре
    fireEvent.click(within(dialog).getByTestId("teleprompter-opening-1"));
    expect(within(dialog).getByTestId("teleprompter-opening-1")).toHaveAttribute("aria-pressed", "true");
    expect(within(dialog).getByTestId("speech-current")).toHaveTextContent("Если ты всё ещё делаешь");

    // Закрытие кнопкой закрытия возвращает к той же переписке
    fireEvent.click(within(dialog).getByRole("button", { name: "Закрыть" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(screen.getAllByTestId("assistant-turn")).toHaveLength(turnsBefore);
    expect(document.body.textContent).toContain("Спорная мысль по моей нише");
    expect(document.body.textContent).toContain("Все любят повторять одну и ту же красивую схему");

    // Повторное открытие и закрытие кликом вне оверлея возвращает к той же переписке
    fireEvent.click(screen.getByTestId("open-teleprompter"));
    await screen.findByRole("dialog");
    expect(await screen.findByTestId("speech-reader")).toBeInTheDocument();

    fireEvent.pointerDown(document.body, { button: 0, ctrlKey: false });
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(screen.getAllByTestId("assistant-turn")).toHaveLength(turnsBefore);
    expect(document.body.textContent).toContain("Все любят повторять одну и ту же красивую схему");
  });

  it("не показывает кнопку «Открыть телесуфлёр» у обычных ответов и у других сценариев", () => {
    const turns: AssistantTurn[] = [
      {
        id: "t-regular",
        at: 1000,
        user: "Какие идеи для роликов заходят в моей нише?",
        answer: {
          kind: "text",
          text: "Вот 3 идеи для коротких роликов с разбором частых ошибок.",
        },
      },
      {
        id: "t-carousel",
        at: 2000,
        user: [
          "Сценарий: Карусель в Instagram",
          "- О чём будет карусель? Разбор ошибок в рилс",
          "- Сколько слайдов? 7 слайдов",
          "- Что в финале? Сохранение поста",
        ].join("\n"),
        scenarioTitle: "Карусель в Instagram",
        answer: {
          kind: "text",
          text: "Слайд 1: Главная ошибка в рилс.\nСлайд 2: Почему люди пролистывают на второй секунде.",
        },
      },
    ];

    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AssistantChat initialTurns={turns} />
      </LangProvider>,
    );

    expect(screen.getAllByTestId("assistant-turn")).toHaveLength(2);
    expect(screen.queryByTestId("open-teleprompter")).not.toBeInTheDocument();
    expect(screen.queryByTestId("oki-yapping-teleprompter-action")).not.toBeInTheDocument();
  });
});
