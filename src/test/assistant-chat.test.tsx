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
  askCabinetHelpMaybeVoice: (a: { question: string; context: unknown; turn?: unknown; voice?: boolean }) =>
    ask({ data: { question: a.question, context: a.context, turn: a.turn, voice: a.voice } }),
}));
const proactive = vi.fn(async () => null as unknown);
vi.mock("@/lib/chat-proactive.functions", () => ({ getChatProactiveState: () => proactive() }));
vi.mock("@/lib/onboarding-chat.functions", () => ({
  getChatHelpTurns: vi.fn(async () => ({ ok: true, helpTurns: [] })),
}));

const voiceStatus = vi.fn(async () => ({ available: false }));
vi.mock("@/lib/oki-voice.functions", () => ({
  getOkiVoiceStatus: () => voiceStatus(),
  transcribeOkiSpeech: vi.fn(),
}));

import * as chatAnalysis from "@/lib/chat-account-analysis";
import { getChatHelpTurns } from "@/lib/onboarding-chat.functions";
import { AssistantChat } from "@/components/cabinet/AssistantChat";
import { resetOkiVoiceAvailability } from "@/components/cabinet/OkiVoiceControls";
import { endOkiVoiceSession, resetOkiVoiceSession } from "@/lib/oki-voice-session";
import { LangProvider } from "@/lib/i18n";
import { ru } from "@/lib/cabinet-i18n/ru";
import { casualHelpText, fallbackHelpText, startInChatAnswer, isGreeting, looksLikeUnpackGate, mentionsProvider, rewriteDirectionToNiche } from "@/lib/cabinet-help";
import { isChatSectionId } from "@/lib/cabinet-chat-links";
import { notifyOkiConversationChanged, SINCE_KEY } from "@/lib/chat-session";

afterEach(() => {
  cleanup();
  ask.mockReset();
  startConversation.mockReset();
  vi.mocked(getChatHelpTurns).mockReset().mockResolvedValue({ ok: true, helpTurns: [], conversationId: null });
  requestAnalysis.mockReset();
  saveAnalysis.mockReset();
  voiceStatus.mockReset();
  voiceStatus.mockResolvedValue({ available: false });
  window.localStorage.clear();
  resetOkiVoiceAvailability();
});

function wrap(props: Partial<React.ComponentProps<typeof AssistantChat>> = {}, lang: "ru" | "en" = "ru") {
  const onReady = vi.fn();
  render(
    <LangProvider initialLang={lang} initialSource="saved">
      <AssistantChat onReady={onReady} {...props} />
    </LangProvider>,
  );
  return { onReady };
}

describe("«Чат» - помощник без онбординга (1.169)", () => {
  it("первый вход ждёт историю и открывает компактное приветствие, не создавая диалог", async () => {
    type Response = Awaited<ReturnType<typeof getChatHelpTurns>>;
    let restore!: (value: Response) => void;
    vi.mocked(getChatHelpTurns).mockImplementationOnce(() => new Promise(resolve => { restore = resolve; }));
    const { onReady } = wrap();
    await waitFor(() => expect(getChatHelpTurns).toHaveBeenCalledOnce());
    expect(screen.queryByTestId("assistant-focused-start")).not.toBeInTheDocument();
    expect(screen.queryByTestId("assistant-input")).not.toBeInTheDocument();
    await act(async () => restore({ ok: true, conversationId: null, helpTurns: [] }));
    expect(onReady).toHaveBeenCalledOnce();
    expect(screen.getByRole("heading", { name: "Привет, я OKI" })).toBeVisible();
    expect(screen.getByTestId("assistant-start-chips").querySelectorAll("button")).toHaveLength(2);
    expect(screen.queryByTestId("assistant-start-utp")).not.toBeInTheDocument();
    expect(screen.queryByTestId("assistant-start-plan")).not.toBeInTheDocument();
    expect(screen.queryByTestId("oki-first-run")).not.toBeInTheDocument();
    expect(startConversation).not.toHaveBeenCalled();
    expect(ask).not.toHaveBeenCalled();
  });

  it("повторный вход с сохранённым пустым диалогом открывает тот же экран без новой записи", async () => {
    const conversationId = "22222222-2222-4222-8222-222222222222";
    vi.mocked(getChatHelpTurns).mockResolvedValue({ ok: true, conversationId, helpTurns: [] });
    wrap();
    expect(await screen.findByRole("heading", { name: "Привет, я OKI" })).toBeVisible();
    cleanup();
    wrap();
    expect(await screen.findByRole("heading", { name: "Привет, я OKI" })).toBeVisible();
    expect(screen.getByTestId("assistant-input")).toHaveValue("");
    expect(getChatHelpTurns).toHaveBeenCalledTimes(2);
    expect(startConversation).not.toHaveBeenCalled();
    expect(ask).not.toHaveBeenCalled();
  });

  it("после обновления сохранённая переписка важнее старой локальной метки нового чата", async () => {
    window.localStorage.setItem(SINCE_KEY, String(Date.now()));
    const conversationId = "22222222-2222-4222-8222-222222222222";
    vi.mocked(getChatHelpTurns).mockResolvedValueOnce({ ok: true, conversationId, helpTurns: [
      { id: "saved", at: Date.now() - 60_000, user: "Мой прошлый вопрос", answer: { kind: "text", text: "Сохранённый ответ" } },
    ] });
    wrap();
    expect(await screen.findByText("Сохранённый ответ")).toBeVisible();
    expect(screen.getByTestId("assistant-composer")).toHaveAttribute("data-dock", "bottom");
    expect(screen.queryByTestId("assistant-focused-start")).not.toBeInTheDocument();
    expect(startConversation).not.toHaveBeenCalled();
    expect(ask).not.toHaveBeenCalled();
  });

  it("сохранённая история с сервера не показывает списание кредитов под ответами", async () => {
    vi.mocked(getChatHelpTurns).mockResolvedValueOnce({ ok: true, conversationId: "22222222-2222-4222-8222-222222222222", helpTurns: [
      { id: "saved", at: Date.now() - 60_000, user: "Мой прошлый вопрос", answer: { kind: "text", text: "Сохранённый ответ консилиума. Консилиум: над ответом работали 3 из 4 участников.", billing: { credits: 13, balance: 1652, plan: "paid", allowance: 2500 } } },
    ] });
    wrap();
    await waitFor(() => expect(screen.getByTestId("assistant-feed")).toHaveTextContent("Сохранённый ответ консилиума."));
    const feed = screen.getByTestId("assistant-feed");
    expect(feed).toHaveTextContent("Консилиум: над ответом работали 3 из 4 участников.");
    expect(screen.queryAllByTestId("oki-billing")).toHaveLength(0);
    expect(feed.textContent).not.toMatch(/Списано|Осталось .*кредит/);
  });

  it("предупреждение о нехватке кредитов остаётся в чате", async () => {
    ask.mockResolvedValue({
      ok: false,
      error: "x",
      blocked: "no_credits",
      account: { credits: 0, balance: 0, plan: "paid", allowance: 2500, periodEnd: "2027-01-15T09:00:00.000Z" },
    });
    wrap({ initialTurns: [] });
    fireEvent.change(screen.getByTestId("assistant-input"), { target: { value: "Напиши три идеи постов о том, как научиться готовить вкусный кофе дома" } });
    fireEvent.click(screen.getByTestId("assistant-send"));
    const card = await screen.findByTestId("oki-block");
    expect(card.textContent).toContain("Кредиты по подписке на этот месяц закончились.");
    expect(screen.getByTestId("oki-block-credits-details").textContent).toContain("Подписка xReels · Осталось 0 из 2 500");
  });

  it("ошибка истории не подменяется пустым чатом", async () => {
    vi.mocked(getChatHelpTurns).mockRejectedValueOnce(new Error("offline fixture"));
    wrap();
    expect(await screen.findByRole("alert")).toHaveTextContent("Не удалось загрузить историю чата.");
    expect(screen.getByRole("button", { name: "Повторить" })).toBeVisible();
    expect(screen.queryByTestId("assistant-focused-start")).not.toBeInTheDocument();
    expect(screen.queryByTestId("assistant-input")).not.toBeInTheDocument();
    expect(startConversation).not.toHaveBeenCalled();
  });

  it("вопрос уходит помощнику с разделом «чат», ответ появляется в ленте", async () => {
    ask.mockResolvedValue({ ok: true, intent: "help", answer: { kind: "text", text: "Ролики собираются в Цехе." } });
    wrap({ initialTurns: [] });
    fireEvent.change(screen.getByTestId("assistant-input"), { target: { value: "Как собрать ролик?" } });
    fireEvent.click(screen.getByTestId("assistant-send"));
    await screen.findByText("Ролики собираются в Цехе.");
    const arg = ask.mock.calls[0]?.[0] as { data: { question: string; context: { section: string }; turn: { keep: boolean } } };
    expect(arg.data.question).toBe("Как собрать ролик?");
    expect(arg.data.context.section).toBe("chat");
    expect(arg.data.turn.keep).toBe(true);
    // После первого вопроса подсказки-чипы больше не мешают.
    expect(screen.queryByTestId("assistant-suggestions")).toBeNull();
  });

  it("при сбое сети оставляет подсказку и распаковку в чате", async () => {
    ask.mockRejectedValue(new Error("network"));
    wrap({ initialTurns: [] });
    fireEvent.change(screen.getByTestId("assistant-input"), { target: { value: "Не понимаю, что делать" } });
    fireEvent.click(screen.getByTestId("assistant-send"));
    await waitFor(() => expect(screen.getByTestId("assistant-feed").textContent).toContain("Что выберешь?"));
    const feed = screen.getByTestId("assistant-feed").textContent ?? "";
    expect(feed).not.toContain(ru.assistantChat.error);
    expect(feed).not.toContain("Производств");
    expect(feed).toContain("100 кредитов");
    expect(feed).toContain("@нику");
    expect(requestAnalysis).not.toHaveBeenCalled();
    expect(ask).toHaveBeenCalledOnce();
  });

  it("разбирает выбранный Instagram прямо в чате и предлагает Reels после результата", async () => {
    requestAnalysis.mockResolvedValue({
      state: "ready", accountId: "ig-1", analyzedAt: null, summary: "Из сохранённого разбора: 7 роликов.",
    });
    const onOpenSection = vi.fn();
    wrap({ initialTurns: [], onOpenSection, socialAccounts: [{ id: "ig-1", platform: "instagram", username: "test_account" }] });
    expect(screen.getByTestId("assistant-start-unpack").textContent).toBe("Разобрать аккаунт");
    fireEvent.click(screen.getByTestId("assistant-start-unpack"));
    fireEvent.click(await screen.findByTestId("oki-pick-existing-account"));
    expect(await screen.findAllByText(/Из сохранённого разбора/)).not.toHaveLength(0);
    expect(requestAnalysis).toHaveBeenCalledExactlyOnceWith({ data: { accountId: "ig-1", action: "start", lang: "ru" } });
    expect(onOpenSection).not.toHaveBeenCalled();
    expect(ask).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("oki-guidance-action"));
    expect((screen.getByTestId("assistant-input") as HTMLTextAreaElement).value).toContain("про мой продукт");
    expect(ask).not.toHaveBeenCalled();
  });

  it("после долгого разбора проверяет статус того же аккаунта без повторного запуска", async () => {
    const wait = vi.spyOn(chatAnalysis, "waitForChatAccountAnalysis")
      .mockResolvedValueOnce({ accountId: "ig-1", state: "waiting_timeout" })
      .mockResolvedValueOnce({ accountId: "ig-1", state: "waiting_timeout" })
      .mockResolvedValueOnce({ accountId: "ig-1", state: "ready", analyzedAt: null, summary: "Готовый результат по выбранному аккаунту." });
    try {
      requestAnalysis
        .mockResolvedValueOnce({ state: "pending", accountId: "ig-1", startedAt: null })
        .mockResolvedValueOnce({ state: "pending", accountId: "ig-1", startedAt: null })
        .mockResolvedValueOnce({ state: "pending", accountId: "ig-1", startedAt: null });
      wrap({ initialTurns: [], socialAccounts: [{ id: "ig-1", platform: "instagram", username: "test_account" }] });
      fireEvent.click(screen.getByTestId("assistant-start-unpack"));
      fireEvent.click(await screen.findByTestId("oki-pick-existing-account"));
      fireEvent.click(await screen.findByRole("button", { name: "Повторить разбор" }));
      await waitFor(() => expect(requestAnalysis).toHaveBeenCalledTimes(2));
      await waitFor(() => expect(screen.getByRole("button", { name: "Повторить разбор" })).toBeEnabled());
      fireEvent.click(screen.getByRole("button", { name: "Повторить разбор" }));
      expect(await screen.findByText(/Готовый результат по выбранному аккаунту/)).toBeVisible();
      expect(requestAnalysis.mock.calls.map(([payload]) => payload.data)).toEqual([
        { accountId: "ig-1", action: "start", lang: "ru" },
        { accountId: "ig-1", action: "status", lang: "ru" },
        { accountId: "ig-1", action: "status", lang: "ru" },
      ]);
      expect(screen.getAllByTestId("assistant-turn")).toHaveLength(1);
      expect(ask).not.toHaveBeenCalled();
    } finally {
      wait.mockRestore();
    }
  });

  it("не оставляет обещание «проверяю», если сервер вернул другой аккаунт", async () => {
    requestAnalysis.mockResolvedValue({
      state: "ready", accountId: "ig-other", analyzedAt: null, summary: "Не тот аккаунт.",
    });
    wrap({ initialTurns: [], socialAccounts: [{ id: "ig-1", platform: "instagram", username: "test_account" }] });
    fireEvent.click(screen.getByTestId("assistant-start-unpack"));
    fireEvent.click(await screen.findByTestId("oki-pick-existing-account"));
    expect(await screen.findByText(/Не удалось подтвердить, что разбор относится к выбранному аккаунту/)).toBeVisible();
    expect(screen.queryByText("Не тот аккаунт.")).not.toBeInTheDocument();
    expect(saveAnalysis).not.toHaveBeenCalled();
  });

  it("показывает сбой оплаты сервиса разбора и открывает описание продукта без повторного запуска", async () => {
    requestAnalysis
      .mockResolvedValueOnce({ state: "pending", accountId: "ig-1", startedAt: null })
      .mockResolvedValueOnce({ state: "failed", accountId: "ig-1", reason: "billing_unavailable" });
    wrap({ initialTurns: [], socialAccounts: [{ id: "ig-1", platform: "instagram", username: "test_account" }] });
    fireEvent.click(screen.getByTestId("assistant-start-unpack"));
    fireEvent.click(await screen.findByTestId("oki-pick-existing-account"));
    expect(await screen.findByText(/Разбор временно недоступен из-за оплаты на нашей стороне/)).toBeTruthy();
    expect(screen.getByTestId("assistant-feed")).not.toHaveTextContent(/402|grok|xai/i);
    const cta = screen.getByTestId("oki-guidance-action");
    expect(cta).toHaveTextContent("Рассказать о продукте");
    await waitFor(() => expect(cta).not.toBeDisabled());
    fireEvent.click(cta);
    expect(screen.getByTestId("assistant-input")).toHaveValue("Предложи хуки для видео Reels прямо в чате.\nЧто продаю:\nКому: ");
    expect(screen.getByTestId("assistant-feed")).toHaveTextContent("Что продаёшь и кому?");
    expect(requestAnalysis.mock.calls.map(([r]) => r.data.action)).toEqual(["start", "status"]);
    expect(saveAnalysis).not.toHaveBeenCalled();
    expect(ask).not.toHaveBeenCalled();
    expect(screen.queryByTestId("oki-billing")).toBeNull();
  });


  it("показывает дату предыдущего разбора и не выдаёт его за свежий", async () => {
    requestAnalysis.mockResolvedValue({
      state: "failed", reason: "billing_unavailable", accountId: "ig-1",
      previous: { analyzedAt: "2026-12-14T12:00:00Z", summary: "Разбор @test_account\nПрежняя подтверждённая сводка" },
    });
    wrap({ initialTurns: [], socialAccounts: [{ id: "ig-1", platform: "instagram", username: "test_account" }] });
    fireEvent.click(screen.getByTestId("assistant-start-unpack"));
    fireEvent.click(await screen.findByTestId("oki-pick-existing-account"));
    expect(await screen.findByText(/Предыдущий разбор от 14 декабря 2026 г. \(данные могли измениться\)/)).toBeTruthy();
    expect(await screen.findByText(/Прежняя подтверждённая сводка/)).toBeTruthy();
    expect(screen.getByTestId("assistant-feed")).toHaveTextContent("Покупка подписки не устранит этот сбой.");
    const product = screen.getByRole("button", { name: "Рассказать о продукте" });
    fireEvent.click(product);
    expect(screen.getByTestId("assistant-input")).toHaveValue("Предложи хуки для видео Reels прямо в чате.\nЧто продаю:\nКому: ");
    expect(requestAnalysis).toHaveBeenCalledOnce();
    expect(saveAnalysis).not.toHaveBeenCalled();
    expect(ask).not.toHaveBeenCalled();
  });

  it("после сбоя даёт нейтральную помощь с текущей подпиской только по запросу и открывает раздел, а не оплату", async () => {
    requestAnalysis.mockResolvedValue({ state: "failed", reason: "billing_unavailable", accountId: "ig-1" });
    const onOpenSection = vi.fn();
    const onPickSubscription = vi.fn();
    wrap({ initialTurns: [], onOpenSection, onPickSubscription, socialAccounts: [{ id: "ig-1", platform: "instagram", username: "test_account" }] });
    fireEvent.click(screen.getByTestId("assistant-start-unpack"));
    fireEvent.click(await screen.findByTestId("oki-pick-existing-account"));
    expect(await screen.findByText(/Покупка подписки не устранит этот сбой/)).toBeVisible();
    const help = screen.getByRole("button", { name: "Помочь выбрать" });
    expect(help).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Подписка xReels")).not.toBeInTheDocument();
    fireEvent.click(help);
    expect(help).toHaveAttribute("aria-expanded", "true");
    const panel = screen.getByRole("region", { name: "Помочь выбрать" });
    expect(panel).toHaveTextContent("Базовый");
    expect(panel).toHaveTextContent("1 690 ₽ в месяц");
    expect(panel).toHaveTextContent("Бесплатно можно собрать 5 подложек из своих видео с хуками");
    expect(panel).toHaveTextContent("автоподложки и Яппинг");
    expect(panel).toHaveTextContent("нейросети, автопилот и авторазмещение");
    expect(panel).not.toHaveTextContent(/1 ?590|4 ?990|2 ?500/);
    expect(onOpenSection).not.toHaveBeenCalled();
    expect(onPickSubscription).not.toHaveBeenCalled();
    expect(requestAnalysis).toHaveBeenCalledOnce();
    expect(ask).not.toHaveBeenCalled();
    expect(screen.queryByTestId("oki-billing")).not.toBeInTheDocument();
    expect(screen.queryByTestId("paywall-card")).not.toBeInTheDocument();
    // Режим одного окна: кнопка «Посмотреть подписки» не переводит в другую вкладку, а показывает подписки прямо в чате и скрывает отвлекающие кнопки ниже.
    expect(screen.queryByTestId("oki-next-steps")).not.toBeInTheDocument();
    const plansBtn = screen.getByRole("button", { name: "Посмотреть подписки" });
    fireEvent.click(plansBtn);
    expect(onOpenSection).not.toHaveBeenCalled();
    expect(onPickSubscription).not.toHaveBeenCalled();
    expect(help).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("region", { name: "Помочь выбрать" })).not.toBeInTheDocument();
  });

  it("отличает реальное ограничение подписки от сбоя и даёт бесплатный вариант без навязчивой оплаты", async () => {
    requestAnalysis.mockResolvedValue({ state: "unavailable", reason: "subscription", accountId: "ig-1" });
    wrap({ initialTurns: [], socialAccounts: [{ id: "ig-1", platform: "instagram", username: "test_account" }] }, "en");
    fireEvent.click(screen.getByTestId("assistant-start-unpack"));
    fireEvent.click(await screen.findByTestId("oki-pick-existing-account"));
    expect(await screen.findByText(/Account analysis requires a subscription/)).toBeVisible();
    expect(screen.getByTestId("assistant-feed")).not.toHaveTextContent("on our side");
    expect(screen.getByRole("button", { name: "Describe your product" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Help me choose" }));
    expect(screen.getByRole("region", { name: "Help me choose" })).toHaveTextContent("Price available at launch");
    expect(screen.queryByTestId("paywall-card")).not.toBeInTheDocument();
    expect(ask).not.toHaveBeenCalled();
  });

  it("ждёт ответ сохранения в конкретном чате, не отправляя свой текст серверу", async () => {
    const conversationId = "22222222-2222-4222-8222-222222222222";
    const analyzedAt = "2026-12-15T12:00:00Z";
    vi.mocked(getChatHelpTurns).mockResolvedValueOnce({ ok: true, conversationId, helpTurns: [] });
    requestAnalysis.mockResolvedValue({ state: "ready", accountId: "ig-2", analyzedAt, summary: "Предыдущая версия текста" });
    let finish!: (value: { ok: true; text: string }) => void;
    saveAnalysis.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    window.localStorage.setItem("xreels-chat-account", "ig-2");
    wrap({ socialAccounts: [
      { id: "ig-1", platform: "instagram", username: "test_first" },
      { id: "ig-2", platform: "instagram", username: "chosen" },
    ] });
    fireEvent.click(await screen.findByTestId("assistant-start-unpack"));
    fireEvent.click((await screen.findAllByTestId("oki-pick-existing-account"))[1]!);
    await waitFor(() => expect(saveAnalysis).toHaveBeenCalledExactlyOnceWith({ data: {
      id: expect.stringMatching(/^analysis-\d{13}-[a-z0-9]{6}$/),
      accountId: "ig-2", conversationId, analyzedAt, lang: "ru",
    } }));
    expect(screen.queryByText(/Предыдущая версия/)).toBeNull();
    await act(async () => finish({ ok: true, text: "Снимок разбора @chosen" }));
    expect(await screen.findByText(/Снимок разбора/)).toBeTruthy();
    expect(screen.getByTestId("oki-guidance-action")).toHaveTextContent("Reels про продукт");
    expect(ask).not.toHaveBeenCalled();
  });

  it("распознаёт точную реплику новичка, не перехватывая конкретные вопросы", () => {
    expect(startInChatAnswer("Привет что делать")?.text).toMatch(/Что выберешь/);
    expect(startInChatAnswer("Так, привет. Что делать в системе?", { platform: "instagram" })?.text).toMatch(/Что выберешь/);
    expect(startInChatAnswer("Я тут впервые. С чего начать?")?.text).toMatch(/100 кредитов/);
    expect(startInChatAnswer("How do I start?")?.text).toMatch(/What do you choose/);
    expect(startInChatAnswer("Привет")).toBeNull();
    expect(startInChatAnswer("Что делать, если оплата не прошла?")).toBeNull();
  });

  it("запасной ответ: на «ты», короткое тире, ссылки только на существующие разделы, без сторонних сервисов", () => {
    const qs = ["Не понимаю, что делать", "Как подключить Instagram?", "Когда выйдут мои ролики?", "Сколько стоит подписка?", "Как сменить нишу?", "Кодовые слова", "How do I start?", "абракадабра"];
    for (const q of qs) {
      const t = fallbackHelpText(q);
      expect(t.length).toBeGreaterThan(20);
      expect(t).not.toMatch(/[—–]|\bвы\b|\bвам\b|\bваш/i);
      expect(mentionsProvider(t)).toBe(false);
      for (const m of t.matchAll(/\(cabinet:([a-z]+)\)/g)) expect(isChatSectionId(m[1])).toBe(true);
    }
    expect(fallbackHelpText("Не понимаю, что делать")).toContain("Что выберешь?");
    expect(fallbackHelpText("Не понимаю, что делать")).not.toContain("(cabinet:studio)");
  });

  it("тексты помощника: на «ты», короткое тире, без обещаний числа роликов", () => {
    const A = ru.assistantChat;
    const all = [A.greeting, A.placeholder, A.error, ...A.suggestions].join("\n");
    expect(all).not.toMatch(/[—–]|\bвы\b|\bвам\b|\bваш|\d+\s*ролик/i);
  });

  it("на «Хай» помощник здоровается и предлагает Цех, без гейта по памяти", async () => {
    ask.mockResolvedValue({
      ok: true,
      intent: "help",
      answer: { kind: "text", text: casualHelpText("Хай", { nicheEmpty: true }) },
    });
    wrap({ initialTurns: [] });
    fireEvent.change(screen.getByTestId("assistant-input"), { target: { value: "Хай" } });
    fireEvent.click(screen.getByTestId("assistant-send"));
    await waitFor(() => expect(screen.getByTestId("assistant-feed").textContent).toMatch(/Добр|На связи|Тут|Я тут|А вот и я|Ага, здесь|Слушаю|Привет|О, привет/));
    const feed = screen.getByTestId("assistant-feed").textContent ?? "";
    expect(feed).not.toContain("Спрашивай что угодно про платформу - подскажу, где что находится и что делать дальше. Начни");
    expect(feed).toContain("Производств");
    expect(feed).not.toMatch(/[Цц]ех/);
    expect(feed).not.toMatch(/сначала заполни базу знаний о тебе|потом отвечу на всё/i);
    expect(feed).not.toMatch(/[—–]/);
  });

  it("приветствие и запасной ответ: память по желанию, раздел называется «База знаний о тебе»", () => {
    expect(isGreeting("Хай")).toBe(true);
    expect(isGreeting("Привет!")).toBe(true);
    expect(isGreeting("Как собрать ролик?")).toBe(false);
    const hi = casualHelpText("Хай", { nicheEmpty: true });
    expect(hi).toMatch(/Добр|На связи|Тут|Я тут|А вот и я|Ага, здесь|Слушаю|Привет|О, привет/);
    expect(hi).not.toContain("Спрашивай что угодно про платформу");
    expect(hi).not.toContain("cabinet:");
    // Распаковка в приветствии - только в части вариантов и всегда по желанию, без гейта.
    if (hi.includes("аспаковк")) expect(hi).toMatch(/по желанию|в любой момент/);
    expect(hi).not.toMatch(/сначала заполни базу знаний о тебе|потом отвечу|направление/i);
    expect(looksLikeUnpackGate("Сначала заполни базу знаний о тебе - потом отвечу на всё остальное. Какое у тебя направление?")).toBe(true);
    expect(looksLikeUnpackGate("Начни с Цеха: загрузи видео.")).toBe(false);
    const rewritten = rewriteDirectionToNiche("Какое у тебя направление? Открой раздел «Направление».");
    expect(rewritten).toContain("ниша");
    expect(rewritten).toContain("«База знаний о тебе»");
    expect(fallbackHelpText("Хай")).not.toMatch(/cabinet:/);
  });

  it("кабинет: главный экран - «Цех», чат - отдельный раздел, онбординг-чата нет", () => {
    const cab = readFileSync("src/routes/_authenticated/cabinet.tsx", "utf8");
    expect(cab).toContain('useState<Screen>("start")');
    expect(cab).toContain("<AssistantChat");
    expect(cab).not.toContain("<OkiWelcomeGate");
    expect(cab).not.toContain("<OnboardingChat");
    expect(cab).not.toContain("<UnpackGateCard");
    expect(cab).not.toContain("<UnpackBanner");
    // Пункта «Чат» в боковом меню больше нет.
    expect(cab).not.toContain('id: "chat"');
    // «Цех» стал вкладкой «Производство» в «Моём контенте» (1.437): пункт меню один - «Мой контент» (id studio).
    const studio = cab.indexOf('id: "studio"');
    expect(studio).toBeGreaterThan(-1);
    expect(cab).not.toContain('id: "content"');
    expect(cab).toContain('id: "trends"');
    expect(cab).toContain("group: t.nav.production");
  });
});

describe("«Чат» - проактивные подсказки", () => {
  const facts = { direction: true, backings: 0, reels: 0, awaiting: 0, socials: 1, keywordBots: 0 };

  const existingTurn = [{ id: "existing", at: Date.now(), user: "Старый вопрос", answer: { kind: "text" as const, text: "Старый ответ" } }];

  it("по состоянию показывает подсказку с чипами, чип не уводит из чата и прячет подсказку", async () => {
    const onOpenSection = vi.fn();
    ask.mockResolvedValue({ ok: true, intent: "help", answer: { kind: "text", text: "Подойдут видео, где ты в кадре." } });
    wrap({ initialTurns: existingTurn, initialProactive: { userId: "u1", facts }, onOpenSection });
    const card = await screen.findByTestId("assistant-proactive");
    expect(card.getAttribute("data-hint")).toBe("backings");
    expect(card.textContent).toContain("подложки");
    expect(card.textContent).not.toMatch(/контент-завод/i);
    fireEvent.click(screen.getByText("Какие видео подойдут?"));
    expect(onOpenSection).not.toHaveBeenCalled();
    expect(screen.queryByTestId("assistant-proactive")).toBeNull();
    const saved = JSON.parse(window.localStorage.getItem("xreels:chat-hints:u1") ?? "{}");
    expect(saved.dismissed).toContain("backings");
  });

  it("скрытая подсказка не возвращается при следующем открытии чата", async () => {
    wrap({ initialTurns: existingTurn, initialProactive: { userId: "u2", facts } });
    await screen.findByTestId("assistant-proactive");
    fireEvent.click(screen.getByText("Не сейчас"));
    expect(screen.queryByTestId("assistant-proactive")).toBeNull();
    cleanup();
    wrap({ initialTurns: existingTurn, initialProactive: { userId: "u2", facts } });
    await waitFor(() => expect(screen.getByTestId("assistant-composer")).toBeTruthy());
    expect(screen.queryByTestId("assistant-proactive")).toBeNull();
  });

  it("чип-вопрос уходит помощнику как обычное сообщение", async () => {
    ask.mockResolvedValue({ ok: true, intent: "help", answer: { kind: "text", text: "Подойдут видео, где ты в кадре." } });
    wrap({ initialTurns: existingTurn, initialProactive: { userId: "u3", facts } });
    await screen.findByTestId("assistant-proactive");
    fireEvent.click(screen.getByText("Какие видео подойдут?"));
    await screen.findByText("Подойдут видео, где ты в кадре.");
    expect((ask.mock.calls[0]?.[0] as { data: { question: string } }).data.question).toBe("Какие видео подойдут для подложек?");
  });

  it("сервер не ответил - чат работает без подсказки", async () => {
    proactive.mockRejectedValueOnce(new Error("down"));
    const { onReady } = wrap();
    await waitFor(() => expect(onReady).toHaveBeenCalled());
    expect(screen.queryByTestId("assistant-proactive")).toBeNull();
    expect(screen.getByTestId("assistant-input")).toBeTruthy();
  });
});

describe("голос OKI в чате убран", () => {
  it("даже если голос доступен, в чате нет плашки разговора, волны и озвучки: только микрофон и «Отправить»", async () => {
    voiceStatus.mockResolvedValue({ available: true });
    wrap({ initialTurns: [] });
    expect(await screen.findByTestId("chat-mic")).toBeTruthy();
    expect(screen.queryByTestId("oki-talk")).toBeNull();
    expect(screen.queryByTestId("oki-autoplay")).toBeNull();
    expect(screen.queryByTestId("oki-speak")).toBeNull();
    expect(screen.queryByTestId("voice-mic")).toBeNull();
    expect(screen.queryByTestId("oki-voice-bar")).toBeNull();
    const all = screen.getByTestId("assistant-chat").textContent ?? "";
    expect(all).not.toMatch(/elevenlabs|zernio/i);
  });

  it("в рабочем чате нет кнопки «Новый чат» в шапке", async () => {
    wrap({ initialTurns: [{ id: "t1", at: Date.now(), user: "Привет", answer: { kind: "text", text: "Здравствуй" } }] });
    expect(await screen.findByTestId("assistant-pill")).toBeTruthy();
    expect(screen.queryByTestId("assistant-new-chat")).toBeNull();
    expect(screen.getByTestId("assistant-send")).toBeTruthy();
    expect(screen.getByTestId("chat-mic")).toBeTruthy();
  });
});

describe("стартовый экран чата", () => {
  it("явный «Новый чат»: поле ввода и две кнопки без автоматического каталога или акций", async () => {
    const onOpenSection = vi.fn();
    wrap({
      initialTurns: [],
      initialProactive: { userId: "focused", facts: { direction: true, backings: 0, reels: 0, awaiting: 0, socials: 1, keywordBots: 0 } },
      plan: "demo",
      onOpenSection,
    });
    expect(screen.getByRole("heading", { name: "Привет, я OKI" })).toBeVisible();
    const input = screen.getByTestId("assistant-input");
    expect(input).toBeVisible();
    expect(input).not.toHaveFocus();
    expect(input).toHaveValue("");
    expect(input).toHaveAccessibleName(ru.assistantChat.placeholder);
    expect(screen.getByTestId("assistant-typing")).toHaveAttribute("aria-hidden", "true");
    fireEvent.focus(input);
    expect(screen.getByTestId("assistant-typing")).toBeVisible();
    expect(input).toHaveValue("");
    fireEvent.blur(input);
    expect(screen.getByTestId("assistant-typing")).toBeVisible();
    expect(screen.getByTestId("assistant-start-chips").querySelectorAll("button")).toHaveLength(2);
    expect(screen.getByTestId("assistant-start-unpack")).toHaveTextContent("Разобрать аккаунт");
    expect(screen.getByTestId("oki-start-questions")).toHaveTextContent("Несколько вопросов");
    expect(screen.queryByTestId("assistant-start-capabilities")).not.toBeInTheDocument();
    expect(screen.queryByTestId("oki-newcomer-connect")).not.toBeInTheDocument();
    expect(screen.queryByTestId("oki-newcomer-fork")).not.toBeInTheDocument();
    expect(screen.queryByTestId("oki-free-remaining")).not.toBeInTheDocument();
    expect(screen.queryByTestId("oki-sales")).not.toBeInTheDocument();
    expect(screen.queryByText(/осталось 5 из 5/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Могу помочь начать с подложек/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Расскажи подробнее" })).not.toBeInTheDocument();
    expect(screen.getAllByTestId("chat-mode-trigger").length).toBeGreaterThan(0);
    expect(screen.queryByTestId("chat-account-trigger")).not.toBeInTheDocument();
    expect(screen.queryByTestId("chat-account-bar")).not.toBeInTheDocument();
    for (const id of ["assistant-start-utp", "assistant-starter", "capabilities", "assistant-start-plan", "chat-account-connect", "assistant-proactive", "mcp-status-badge", "mcp-status-badge-placeholder"]) {
      expect(screen.queryByTestId(id), id).not.toBeInTheDocument();
    }
    expect(onOpenSection).not.toHaveBeenCalled();
    expect(ask).not.toHaveBeenCalled();
    expect(requestAnalysis).not.toHaveBeenCalled();
  });

  it("«Несколько вопросов» спрашивает, чем человек занимается", async () => {
    wrap({ initialTurns: [] });
    fireEvent.click(screen.getByTestId("oki-start-questions"));
    expect(await screen.findByText(/Чем ты занимаешься/)).toBeVisible();
    expect(screen.getByTestId("assistant-feed")).toHaveTextContent("Несколько вопросов");
  });

  it("на старте новичка нет справки «Что ты умеешь?»", () => {
    wrap({ initialTurns: [] });
    expect(screen.queryByRole("button", { name: "Что ты умеешь?" })).not.toBeInTheDocument();
    expect(screen.queryByTestId("assistant-start-capability-reply")).not.toBeInTheDocument();
  });

  it("кнопка анализа без Instagram просит ссылку или @ник и не показывает API-ключ", async () => {
    const onOpenSection = vi.fn();
    wrap({ initialTurns: [], onOpenSection, socialAccounts: [{ id: "tt-a", platform: "tiktok", username: "qa" }] });
    fireEvent.click(screen.getByRole("button", { name: "Разобрать аккаунт" }));
    expect(await screen.findByTestId("oki-chat-public-handle")).toBeVisible();
    expect(screen.getByTestId("assistant-focused-reply")).toHaveTextContent("Пришли ссылку на профиль Instagram или @ник");
    expect(screen.getByTestId("assistant-focused-reply")).toHaveTextContent("открытую страницу");
    expect(screen.queryByTestId("oki-chat-api-key")).not.toBeInTheDocument();
    expect(screen.queryByText(/Зарегистрируйся|API-ключ|Сохранить ключ/)).not.toBeInTheDocument();
    expect(screen.queryByTestId("oki-next-steps")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Создать видео нейросетями" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Сделать карусель" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Создать картинки" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Сделать подложку + хук" })).not.toBeInTheDocument();
    expect(screen.getByTestId("assistant-focused-reply")).not.toHaveTextContent(/zernio/i);
    expect(ask).not.toHaveBeenCalled();
    expect(requestAnalysis).not.toHaveBeenCalled();
  });

  it("ссылка или @ник из шага нового аккаунта уходит в чат на разбор", async () => {
    ask.mockResolvedValue({
      ok: true,
      intent: "help",
      answer: { kind: "text", text: "Быстрый разбор @demo.brand по открытым данным, без подключения аккаунта." },
    });
    wrap({ initialTurns: [] });
    fireEvent.click(screen.getByRole("button", { name: "Разобрать аккаунт" }));
    fireEvent.change(await screen.findByTestId("oki-chat-public-handle"), { target: { value: "@demo.brand" } });
    fireEvent.click(screen.getByRole("button", { name: "Разобрать" }));
    await waitFor(() => expect(ask).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ question: "@demo.brand" }) })));
    expect(await screen.findByTestId("assistant-feed")).toHaveTextContent("Быстрый разбор @demo.brand");
    expect(requestAnalysis).not.toHaveBeenCalled();
  });

  it("крутит все примеры в пустом поле два круга даже при открытых возможностях и не трогает черновик/IME", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    try {
      wrap({ initialTurns: [] });
      const input = screen.getByTestId("assistant-input");
      const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms));
      const phrase = ru.assistantChat.start.focusedExamples[0]!;
      expect(ru.assistantChat.start.focusedExamples).toEqual([phrase]);
      expect(phrase).toContain("Что выберешь?");
      expect(phrase).toContain("100 кредитов");
      expect(phrase).toContain("@нику");
      expect(screen.queryByRole("button", { name: "Что ты умеешь?" })).not.toBeInTheDocument();
      expect(screen.queryByText(phrase)).not.toBeInTheDocument();
      for (let round = 0; round < 2; round++) {
        const typing = (Array.from(phrase).length - 1) * 42;
        advance(typing + 30);
        expect(screen.getByTestId("assistant-typing")).toHaveTextContent(phrase);
        expect(input).toHaveValue("");
        advance(8000 - 30);
      }
      fireEvent.focus(input);
      fireEvent.change(input, { target: { value: "Личный черновик" } });
      advance(12000);
      expect(input).toHaveValue("Личный черновик");
      expect(screen.queryByTestId("assistant-typing")).toBeNull();
      fireEvent.change(input, { target: { value: "" } });
      expect(screen.getByTestId("assistant-typing")).toBeVisible();
      fireEvent.compositionStart(input);
      expect(screen.queryByTestId("assistant-typing")).toBeNull();
      fireEvent.keyDown(input, { key: "Enter" });
      expect(ask).not.toHaveBeenCalled();
      fireEvent.compositionEnd(input);
      expect(screen.getByTestId("assistant-typing")).toBeVisible();
      expect(input).toHaveValue("");
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    { locale: "ru", label: "OKI думает…", outcome: "reply" },
    { locale: "en", label: "OKI is thinking…", outcome: "cancelled" },
    { locale: "ru", label: "OKI думает…", outcome: "error" },
  ] as const)("показывает ожидание только для открытого запроса: $outcome", async ({ locale, label, outcome }) => {
    let finish: (value: unknown) => void = () => undefined;
    let fail: (reason: unknown) => void = () => undefined;
    ask.mockImplementationOnce(() => new Promise((resolve, reject) => {
      finish = resolve;
      fail = reject;
    }));
    wrap({ initialTurns: [] }, locale);
    const input = screen.getByTestId("assistant-input");
    const announcer = screen.getByTestId("assistant-working-announcement");
    expect(announcer).toHaveAttribute("role", "status");
    expect(announcer).toHaveAttribute("aria-live", "polite");
    fireEvent.change(input, { target: { value: "Длинный запрос на реальный ответ" } });
    expect(screen.queryByTestId("assistant-working")).toBeNull();
    expect(announcer).toBeEmptyDOMElement();
    fireEvent.keyDown(input, { key: "Enter" });
    const status = screen.getByTestId("assistant-working");
    expect(status).toHaveTextContent(label);
    expect(status).toHaveAttribute("aria-hidden", "true");
    expect(announcer).toHaveTextContent(label);
    await act(async () => {
      if (outcome === "reply") finish({ ok: true, intent: "help", answer: { kind: "text", text: "Готов ответ." } });
      else if (outcome === "cancelled") finish({ ok: false, error: "cancelled" });
      else fail(new Error("network"));
    });
    expect(screen.getByTestId("assistant-working-announcement")).toBe(announcer);
    expect(announcer).toBeEmptyDOMElement();
    expect(screen.queryByTestId("assistant-working")).toBeNull();
    if (outcome === "reply") expect(screen.getByTestId("assistant-feed")).toHaveTextContent("Готов ответ.");
  });

  it("свежий диалог получает компактный экран; переход к истории его снимает", async () => {
    vi.mocked(getChatHelpTurns).mockResolvedValueOnce({ ok: true, helpTurns: [{
      id: "before", at: Date.now(), user: "Прошлый диалог", answer: { kind: "text", text: "Старый ответ" },
    }] } as Awaited<ReturnType<typeof getChatHelpTurns>>);
    wrap();
    expect(await screen.findByText("Прошлый диалог")).toBeVisible();
    act(() => notifyOkiConversationChanged({ id: "new", fresh: true }));
    expect(await screen.findByTestId("assistant-focused-start")).toBeVisible();
    expect(screen.queryByText("Прошлый диалог")).toBeNull();
    expect(screen.getByTestId("assistant-input")).not.toHaveFocus();
    vi.mocked(getChatHelpTurns).mockResolvedValueOnce({ ok: true, helpTurns: [{
      id: "before", at: Date.now(), user: "Прошлый диалог", answer: { kind: "text", text: "Старый ответ" },
    }] } as Awaited<ReturnType<typeof getChatHelpTurns>>);
    act(() => notifyOkiConversationChanged({ id: "old" }));
    expect(await screen.findByText("Прошлый диалог")).toBeVisible();
    expect(screen.queryByTestId("assistant-focused-start")).toBeNull();
    act(() => notifyOkiConversationChanged({ id: "another-new", fresh: true }));
    expect(await screen.findByTestId("assistant-focused-start")).toBeVisible();
    vi.mocked(getChatHelpTurns).mockResolvedValueOnce({ ok: true, conversationId: "previous-empty", helpTurns: [] });
    act(() => notifyOkiConversationChanged({ id: "previous-empty" }));
    expect(await screen.findByTestId("assistant-focused-start")).toBeVisible();
    expect(screen.queryByTestId("assistant-start-utp")).not.toBeInTheDocument();
    expect(screen.queryByText("Прошлый диалог")).not.toBeInTheDocument();
    expect(startConversation).not.toHaveBeenCalled();
  });

  it("выбор старого чата открывает раздел без создания нового", () => {
    const cabinet = readFileSync("src/routes/_authenticated/cabinet.tsx", "utf8");
    const menu = cabinet.slice(cabinet.indexOf("<OkiChatList"), cabinet.indexOf("onPicked={after}"));
    expect(menu).toContain('if (screen !== "chat") go("chat");');
    expect(menu).not.toMatch(/startOkiConversation|requestNewChat/);
  });

  it("на новом экране Enter отправляет, Shift+Enter и ввод через IME не отправляют", async () => {
    ask.mockResolvedValue({ ok: true, intent: "help", answer: { kind: "text", text: "Готов ответ." } });
    wrap({ initialTurns: [] });
    const input = screen.getByTestId("assistant-input");
    fireEvent.change(input, { target: { value: "Проверка отправки" } });
    fireEvent.keyDown(input, { key: "Enter", shiftKey: true });
    fireEvent.keyDown(input, { key: "Enter", isComposing: true });
    expect(ask).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(screen.getByTestId("assistant-feed")).toHaveTextContent("Готов ответ."));
    expect(ask).toHaveBeenCalledOnce();
    expect(screen.queryByTestId("assistant-focused-start")).not.toBeInTheDocument();
  });

  it("«+» открывает меню вложений, подписка доступна по запросу в справке", async () => {
    const onOpenSection = vi.fn();
    wrap({ initialTurns: [], plan: "demo", onOpenSection });
    fireEvent.keyDown(screen.getByTestId("assistant-start-plus"), { key: "Enter" });
    const menu = await screen.findByTestId("chat-attach-menu");
    expect(menu.textContent).toContain("Добавить изображение");
    expect(menu.textContent).toContain("Использовать как референс для генерации");
    expect(menu.textContent).toContain("PDF, DOC, XLS, CSV, TXT - до 5 МБ");
    expect(menu.textContent).toContain("MP4, MOV, WEBM - до 200 МБ");
    expect(menu.textContent).toContain("Добавить контент");
    expect(menu.textContent).not.toMatch(/—/);
    expect(onOpenSection).not.toHaveBeenCalled();
    expect(screen.queryByTestId("assistant-start-plan")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Что ты умеешь?" })).not.toBeInTheDocument();
  });

  it("с активной подпиской плашки тарифа нет", () => {
    wrap({ initialTurns: [], plan: "active" });
    expect(screen.queryByTestId("assistant-start-plan")).toBeNull();
  });

  it("при вводе текста в поле стартового экрана подсказка-печатная машинка не показывается", () => {
    wrap({ initialTurns: [] });
    fireEvent.change(screen.getByTestId("assistant-input"), { target: { value: "привет" } });
    fireEvent.blur(screen.getByTestId("assistant-input"));
    expect(screen.queryByTestId("assistant-typing")).toBeNull();
  });

  it("отказ по тарифу в ответе - карточка тарифа вместо текста ошибки", async () => {
    ask.mockResolvedValue({ ok: false, error: "Полная база знаний о тебе доступна с подпиской. Оформи её." });
    const onOpenSection = vi.fn();
    wrap({ initialTurns: [], onOpenSection });
    fireEvent.change(screen.getByTestId("assistant-input"), { target: { value: "начнём память" } });
    fireEvent.click(screen.getByTestId("assistant-send"));
    fireEvent.click(await screen.findByTestId("plan-limit-pay"));
    expect(onOpenSection).toHaveBeenCalledWith("subscription");
  });
});

describe("лимит в чате OKI", () => {
  it("показывает кнопки «Оформить подписку» и «Подключить MCP» без «попробуй завтра»", async () => {
    ask.mockResolvedValue({
      ok: false,
      error: "На сегодня лимит генераций исчерпан. Новые генерации откроются через 3 ч 20 мин.",
    });
    const onOpenSection = vi.fn();
    const onPickSubscription = vi.fn();
    wrap({ initialTurns: [], onOpenSection, onPickSubscription });
    fireEvent.change(screen.getByTestId("assistant-input"), { target: { value: "привет, помоги" } });
    fireEvent.click(screen.getByTestId("assistant-send"));
    const block = await screen.findByTestId("chat-limit-mcp");
    expect(block.textContent).toContain("Подключи MCP - это твоя подписка ChatGPT, Grok или Claude");
    expect(screen.getByText(/откроются через 3 ч 20 мин/)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/завтра|—|15 в день|15 вопросов/);
    fireEvent.click(screen.getByTestId("chat-limit-subscribe-button"));
    expect(onPickSubscription).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId("chat-limit-mcp-button"));
    expect(onOpenSection).toHaveBeenCalledWith("mcp");
  });
});

describe("лимит длины запроса к OKI", () => {
  it("счётчик появляется ближе к лимиту, отправить больше нельзя", () => {
    wrap({ initialTurns: [] });
    const input = screen.getByTestId("assistant-input") as HTMLTextAreaElement;
    expect(input.maxLength).toBe(20000);
    expect(screen.queryByTestId("char-counter")).toBeNull();
    fireEvent.change(input, { target: { value: "а".repeat(18500) } });
    expect(screen.getByTestId("char-counter").textContent).toBe("18500 / 20000");
    expect((screen.getByTestId("assistant-send") as HTMLButtonElement).disabled).toBe(false);
  });
});

describe("оформление компактного приветствия", () => {
  it("оставляет поле и приветствие без прежнего декоративного слоя", () => {
    wrap({ initialTurns: [] });
    expect(screen.getByTestId("assistant-composer")).toContainElement(
      screen.getByTestId("assistant-start-form"),
    );
    expect(screen.queryByTestId("assistant-glow")).not.toBeInTheDocument();
  });
});

describe("кнопки поля ввода", () => {
  it("все кнопки одного размера, в одной группе, отправка не прижата к рамке", () => {
    wrap({ initialTurns: [] });
    const form = screen.getByTestId("assistant-start-form");
    expect(form.className).toContain("chat-capsule");
    expect(form.className).toContain("min-h-[68px]");
    // Справа две кнопки: микрофон и «Отправить» (пока поле пустое - выключена).
    expect((screen.getByTestId("assistant-send") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId("chat-mic")).toBeTruthy();
    expect(screen.getByTestId("assistant-start-plus").className).toContain("size-11");
    fireEvent.change(screen.getByTestId("assistant-input"), { target: { value: "привет" } });
    const send = screen.getByTestId("assistant-send");
    expect(send.className).toContain("size-11");
  });
});

describe("компактный стартовый экран: шапка и аккаунт", () => {
  it("в чате нет строки аккаунта, анализ просит ссылку или @ник", async () => {
    const onOpenSection = vi.fn();
    wrap({ initialTurns: [], onOpenSection });
    expect(screen.queryByTestId("chat-account-bar")).not.toBeInTheDocument();
    expect(screen.queryByTestId("chat-account-current")).not.toBeInTheDocument();
    expect(screen.getByTestId("oki-chat-subscription").textContent).toBe("Подписка не оплачена");
    fireEvent.click(screen.getByTestId("assistant-start-unpack"));
    expect(await screen.findByTestId("oki-chat-public-handle")).toBeVisible();
    expect(screen.queryByTestId("oki-chat-api-key")).not.toBeInTheDocument();
    expect(screen.queryByTestId("oki-next-steps")).not.toBeInTheDocument();
    expect(onOpenSection).not.toHaveBeenCalled();
  });
  it("с подключённым аккаунтом кнопку новичка не показывает", () => {
    wrap({ initialTurns: [], socialAccounts: [{ id: "ig-1", platform: "instagram", username: "test_account" }] });
    expect(screen.getByTestId("assistant-start-unpack")).toHaveTextContent("Разобрать аккаунт");
    expect(screen.queryByTestId("chat-account-bar")).toBeNull();
  });

  it("над полем ввода нет выбора модели и статуса подключения", () => {
    wrap({ initialTurns: [] });
    expect(screen.getAllByTestId("chat-mode-trigger").length).toBeGreaterThan(0);
    expect(screen.queryByTestId("mcp-status-badge")).toBeNull();
    expect(screen.getByTestId("assistant-composer")).toContainElement(screen.getByTestId("assistant-input"));
  });
});

describe("промо подписки не загромождает стартовый экран", () => {
  it.each(["2026-12-10T12:00:00+03:00", "2026-12-31T23:59:00+03:00", "2027-01-01T00:05:00+03:00"])(
    "демо-пользователь %s видит то же компактное приветствие без баннера",
    (date) => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date(date));
      try {
        wrap({ initialTurns: [], plan: "demo" });
        expect(screen.getByRole("heading", { name: "Привет, я OKI" })).toBeVisible();
        expect(screen.queryByTestId("assistant-start-plan")).not.toBeInTheDocument();
      } finally {
        vi.useRealTimers();
      }
    },
  );
});

describe("typed small talk when the request cannot reach the server", () => {
  it("shows a direct reply with no calendar pitch or section button", async () => {
    ask.mockRejectedValueOnce(new Error("offline fixture"));
    wrap({ initialTurns: [] });
    fireEvent.change(await screen.findByTestId("assistant-input"), { target: { value: "Привет! Как дела?" } });
    fireEvent.click(screen.getByTestId("assistant-send"));
    await screen.findByText("Привет! Всё хорошо, спасибо. Как у тебя?");
    expect(ask).toHaveBeenCalledOnce();
    expect(screen.getByTestId("assistant-chat").textContent).not.toMatch(/Медиаплан|ближайшая публикация/iu);
  });
});

describe("повтор после обрыва связи не дублирует сообщение пользователя", () => {
  it("кнопка «Попробовать ещё раз» перезапускает тот же turn на месте, без второго пузыря сводки", async () => {
    const summary = [
      "Сценарий: Карусель в Instagram",
      "- Какой формат карусели делаем? Список ошибок",
      "- Сколько слайдов делаем? 7-9 слайдов (глубокий разбор)",
      "- Какой визуальный стиль ближе? Светлая редакционная вёрстка",
      "- Что ставим на последний слайд? Напиши кодовое слово",
    ].join("\n");
    ask
      .mockRejectedValueOnce(new Error("502 Bad Gateway"))
      .mockResolvedValueOnce({ ok: true, answer: { kind: "text", text: "Готово, вот структура карусели." } });

    wrap({ initialTurns: [] });
    fireEvent.change(await screen.findByTestId("assistant-input"), { target: { value: summary } });
    fireEvent.click(screen.getByTestId("assistant-send"));

    expect(await screen.findByText(/Связь оборвалась/u)).toBeInTheDocument();
    expect(screen.getAllByText(/Сценарий: Карусель в Instagram/u)).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Попробовать ещё раз" }));

    expect(await screen.findByText("Готово, вот структура карусели.")).toBeInTheDocument();
    expect(screen.getAllByText(/Сценарий: Карусель в Instagram/u)).toHaveLength(1);
    expect(screen.queryByText(/Связь оборвалась/u)).not.toBeInTheDocument();
    expect(ask).toHaveBeenCalledTimes(2);
    expect(ask.mock.calls[1]?.[0]?.data?.turn?.id).toBe(ask.mock.calls[0]?.[0]?.data?.turn?.id);
  });

  it("повтор для turn без ответа (после обрыва) также обновляет существующий turn без дубля", async () => {
    const summary = "Сценарий: Карусель в Instagram\n- Список ошибок";
    ask.mockResolvedValueOnce({ ok: true, answer: { kind: "text", text: "Ответ после повтора." } });

    wrap({ initialTurns: [{ id: "lost-turn-1", at: 1700000000000, user: summary }] });
    expect(await screen.findByText(/Связь оборвалась/u)).toBeInTheDocument();
    expect(screen.getAllByText(/Сценарий: Карусель в Instagram/u)).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Попробовать ещё раз" }));

    expect(await screen.findByText("Ответ после повтора.")).toBeInTheDocument();
    expect(screen.getAllByText(/Сценарий: Карусель в Instagram/u)).toHaveLength(1);
    expect(ask).toHaveBeenCalledOnce();
    expect(ask.mock.calls[0]?.[0]?.data?.turn?.id).toBe("lost-turn-1");
  });
});
