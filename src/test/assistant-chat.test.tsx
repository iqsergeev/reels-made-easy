import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const ask = vi.fn();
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

import { getChatHelpTurns } from "@/lib/onboarding-chat.functions";
import { AssistantChat } from "@/components/cabinet/AssistantChat";
import { resetOkiVoiceAvailability } from "@/components/cabinet/OkiVoiceControls";
import { endOkiVoiceSession, resetOkiVoiceSession } from "@/lib/oki-voice-session";
import { LangProvider } from "@/lib/i18n";
import { ru } from "@/lib/cabinet-i18n/ru";
import { casualHelpText, fallbackHelpText, startInChatAnswer, isGreeting, looksLikeUnpackGate, mentionsProvider, rewriteDirectionToNiche } from "@/lib/cabinet-help";
import { isChatSectionId } from "@/lib/cabinet-chat-links";
import { notifyOkiConversationChanged } from "@/lib/chat-session";

afterEach(() => {
  cleanup();
  ask.mockReset();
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
  it("пустой чат: приветствие, частые вопросы и поле ввода, без шагов памяти", async () => {
    const { onReady } = wrap();
    await waitFor(() => expect(onReady).toHaveBeenCalled());
    // Стартовый экран: заголовок OKI, подзаголовок, поле с примерами и одна строка «Пройти распаковку» вместо других кнопок.
    // Логотип OKI: мордочка вместо «O», имя - в aria-label (текст УТП больше не содержит «OKI», 1.452).
    expect(screen.getByTestId("assistant-start-logo").getAttribute("aria-label")).toBe("OKI");
    expect(screen.getByTestId("assistant-start-utp").textContent?.replace(/\s+/g, " ").trim()).toBe(
      "Делаю видео, картинки, карусели, аватары и озвучку. Разберём аккаунт или твой продукт и подберём идею для Reels.",
    );
    // УТП в две строки: первое предложение и второе - каждая на своей строке (правка владельца 14.12).
    expect(screen.getByTestId("assistant-start-utp-line1").textContent).toBe(
      "Делаю видео, картинки, карусели, аватары и озвучку.",
    );
    expect(screen.getByTestId("assistant-start-utp-line2").textContent).toBe(
      "Разберём аккаунт или твой продукт и подберём идею для Reels.",
    );
    expect(screen.getByTestId("assistant-start-utp-line1").className).toContain("block");
    expect(screen.getByTestId("assistant-start-utp-line2").className).toContain("block");
    // Подпись «контент-ассистент» под логотипом OKI убрана (правка владельца в PR #578).
    expect(screen.queryByTestId("assistant-start-subtitle")).toBeNull();
    expect(screen.getByTestId("assistant-start-unpack").textContent).toContain("Распаковка продукта");
    expect(screen.queryByTestId("assistant-start-add-video")).toBeNull();
    expect(screen.queryByTestId("assistant-start-video")).toBeNull();
    // Под полем - первый шаг и четыре подсказки. Видео доступно через плюс.
    expect(screen.getByTestId("assistant-start-chips").querySelectorAll("button").length).toBe(5);
    expect(screen.getByTestId("assistant-input")).toBeTruthy();
    const all = screen.getByTestId("assistant-chat").textContent ?? "";
    expect(all).not.toMatch(/Шаг \d|чем занимаешься/i);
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
    await waitFor(() => expect(screen.getByTestId("assistant-feed").textContent).toContain("короткой распаковки"));
    const feed = screen.getByTestId("assistant-feed").textContent ?? "";
    expect(feed).not.toContain(ru.assistantChat.error);
    expect(feed).not.toContain("Производств");
    expect(screen.getByTestId("oki-guidance-action").textContent).toBe("Распаковка продукта");
    expect(requestAnalysis).not.toHaveBeenCalled();
    expect(ask).toHaveBeenCalledOnce();
  });

  it("разбирает выбранный Instagram прямо в чате и предлагает Reels после результата", async () => {
    requestAnalysis.mockResolvedValue({
      state: "ready", accountId: "ig-1", analyzedAt: null, summary: "Из сохранённого разбора: 7 роликов.",
    });
    const onOpenSection = vi.fn();
    wrap({ initialTurns: [], onOpenSection, socialAccounts: [{ id: "ig-1", platform: "instagram", username: "test_account" }] });
    expect(screen.getByTestId("assistant-start-unpack").textContent).toBe("Разбор аккаунта");
    fireEvent.click(screen.getByTestId("assistant-start-unpack"));
    expect(await screen.findAllByText(/Из сохранённого разбора/)).not.toHaveLength(0);
    expect(requestAnalysis).toHaveBeenCalledExactlyOnceWith({ data: { accountId: "ig-1", action: "start", lang: "ru" } });
    expect(onOpenSection).not.toHaveBeenCalled();
    expect(ask).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("oki-guidance-action"));
    expect((screen.getByTestId("assistant-input") as HTMLTextAreaElement).value).toContain("про мой продукт");
    expect(ask).not.toHaveBeenCalled();
  });

  it("показывает сбой оплаты сервиса разбора и открывает описание продукта без повторного запуска", async () => {
    requestAnalysis
      .mockResolvedValueOnce({ state: "pending", accountId: "ig-1", startedAt: null })
      .mockResolvedValueOnce({ state: "failed", accountId: "ig-1", reason: "billing_unavailable" });
    wrap({ initialTurns: [], socialAccounts: [{ id: "ig-1", platform: "instagram", username: "test_account" }] });
    fireEvent.click(screen.getByTestId("assistant-start-unpack"));
    expect(await screen.findByText(/Разбор временно недоступен из-за оплаты на нашей стороне/)).toBeTruthy();
    expect(screen.getByTestId("assistant-feed")).not.toHaveTextContent(/402|grok|xai/i);
    const cta = screen.getByTestId("oki-guidance-action");
    expect(cta).toHaveTextContent("Рассказать о продукте");
    await waitFor(() => expect(cta).not.toBeDisabled());
    fireEvent.click(cta);
    expect(screen.getByTestId("assistant-input")).toHaveValue("Предложи три хука для Reels прямо в чате.\nЧто продаю:\nКому: ");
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
    expect(await screen.findByText(/Предыдущий разбор от 14 декабря 2026 г. \(данные могли измениться\)/)).toBeTruthy();
    expect(await screen.findByText(/Прежняя подтверждённая сводка/)).toBeTruthy();
    expect(screen.getByTestId("assistant-feed")).toHaveTextContent("Покупка подписки не устранит этот сбой.");
    const product = screen.getByRole("button", { name: "Рассказать о продукте" });
    fireEvent.click(product);
    expect(screen.getByTestId("assistant-input")).toHaveValue("Предложи три хука для Reels прямо в чате.\nЧто продаю:\nКому: ");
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
    expect(await screen.findByText(/Покупка подписки не устранит этот сбой/)).toBeVisible();
    const help = screen.getByRole("button", { name: "Помочь выбрать" });
    expect(help).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Подписка xReels")).not.toBeInTheDocument();
    fireEvent.click(help);
    expect(help).toHaveAttribute("aria-expanded", "true");
    const panel = screen.getByRole("region", { name: "Помочь выбрать" });
    expect(panel).toHaveTextContent("Подписка xReels");
    expect(panel).toHaveTextContent("1 590 ₽ в месяц");
    expect(panel).toHaveTextContent("три черновых хука доступны без подписки");
    expect(panel).not.toHaveTextContent(/1 ?690|4 ?990|2 ?500/);
    expect(onOpenSection).not.toHaveBeenCalled();
    expect(onPickSubscription).not.toHaveBeenCalled();
    expect(requestAnalysis).toHaveBeenCalledOnce();
    expect(ask).not.toHaveBeenCalled();
    expect(screen.queryByTestId("oki-billing")).not.toBeInTheDocument();
    expect(screen.queryByTestId("paywall-card")).not.toBeInTheDocument();
    const link = screen.getByRole("link", { name: "Посмотреть тарифы" });
    expect(link).toHaveAttribute("href", "/cabinet?section=subscription");
    fireEvent.click(link);
    expect(onOpenSection).toHaveBeenCalledExactlyOnceWith("subscription");
    expect(onPickSubscription).not.toHaveBeenCalled();
    fireEvent.click(help);
    expect(help).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("region", { name: "Помочь выбрать" })).not.toBeInTheDocument();
  });

  it("отличает реальное ограничение подписки от сбоя и даёт бесплатный вариант без навязчивой оплаты", async () => {
    requestAnalysis.mockResolvedValue({ state: "unavailable", reason: "subscription", accountId: "ig-1" });
    wrap({ initialTurns: [], socialAccounts: [{ id: "ig-1", platform: "instagram", username: "test_account" }] }, "en");
    fireEvent.click(screen.getByTestId("assistant-start-unpack"));
    expect(await screen.findByText(/Account analysis requires a subscription/)).toBeVisible();
    expect(screen.getByTestId("assistant-feed")).not.toHaveTextContent("on our side");
    expect(screen.getByRole("button", { name: "Describe your product" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Help me choose" }));
    expect(screen.getByRole("region", { name: "Help me choose" })).toHaveTextContent("$19.40 per month");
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
    expect(startInChatAnswer("Привет что делать")?.cta).toBe("unpack");
    expect(startInChatAnswer("Так, привет. Что делать в системе?", { platform: "instagram" })?.cta).toBe("analyze_account");
    expect(startInChatAnswer("Я тут впервые. С чего начать?")?.cta).toBe("unpack");
    expect(startInChatAnswer("How do I start?")?.cta).toBe("unpack");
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
    expect(fallbackHelpText("Не понимаю, что делать")).toContain("короткой распаковки");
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
    expect(feed).not.toMatch(/сначала заполни память|потом отвечу на всё/i);
    expect(feed).not.toMatch(/[—–]/);
  });

  it("приветствие и запасной ответ: память по желанию, раздел называется «Память»", () => {
    expect(isGreeting("Хай")).toBe(true);
    expect(isGreeting("Привет!")).toBe(true);
    expect(isGreeting("Как собрать ролик?")).toBe(false);
    const hi = casualHelpText("Хай", { nicheEmpty: true });
    expect(hi).toMatch(/Добр|На связи|Тут|Я тут|А вот и я|Ага, здесь|Слушаю|Привет|О, привет/);
    expect(hi).not.toContain("Спрашивай что угодно про платформу");
    expect(hi).toContain("(cabinet:studio)");
    // Распаковка в приветствии - только в части вариантов и всегда по желанию, без гейта.
    if (hi.includes("аспаковк")) expect(hi).toMatch(/по желанию|в любой момент/);
    expect(hi).not.toMatch(/сначала заполни память|потом отвечу|направление/i);
    expect(looksLikeUnpackGate("Сначала заполни память - потом отвечу на всё остальное. Какое у тебя направление?")).toBe(true);
    expect(looksLikeUnpackGate("Начни с Цеха: загрузи видео.")).toBe(false);
    const rewritten = rewriteDirectionToNiche("Какое у тебя направление? Открой раздел «Направление».");
    expect(rewritten).toContain("ниша");
    expect(rewritten).toContain("«Память»");
    expect(fallbackHelpText("Хай")).toMatch(/\(cabinet:(studio|unpack)\)/);
  });

  it("кабинет: главный экран - «Цех», чат - отдельный раздел, онбординг-чата нет", () => {
    const cab = readFileSync("src/routes/_authenticated/cabinet.tsx", "utf8");
    expect(cab).toContain('useState<Screen>("start")');
    expect(cab).toContain("<AssistantChat");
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

  it("по состоянию показывает подсказку с чипами, чип раздела открывает раздел и прячет подсказку", async () => {
    const onOpenSection = vi.fn();
    wrap({ initialTurns: [], initialProactive: { userId: "u1", facts }, onOpenSection });
    const card = await screen.findByTestId("assistant-proactive");
    expect(card.getAttribute("data-hint")).toBe("backings");
    expect(card.textContent).toContain("подложки");
    fireEvent.click(screen.getByText("Загрузить подложки"));
    expect(onOpenSection).toHaveBeenCalledWith("studio");
    expect(screen.queryByTestId("assistant-proactive")).toBeNull();
    const saved = JSON.parse(window.localStorage.getItem("xreels:chat-hints:u1") ?? "{}");
    expect(saved.dismissed).toContain("backings");
  });

  it("скрытая подсказка не возвращается при следующем открытии чата", async () => {
    wrap({ initialTurns: [], initialProactive: { userId: "u2", facts } });
    await screen.findByTestId("assistant-proactive");
    fireEvent.click(screen.getByText("Не сейчас"));
    expect(screen.queryByTestId("assistant-proactive")).toBeNull();
    cleanup();
    wrap({ initialTurns: [], initialProactive: { userId: "u2", facts } });
    await waitFor(() => expect(screen.getByTestId("assistant-start")).toBeTruthy());
    expect(screen.queryByTestId("assistant-proactive")).toBeNull();
  });

  it("чип-вопрос уходит помощнику как обычное сообщение", async () => {
    ask.mockResolvedValue({ ok: true, intent: "help", answer: { kind: "text", text: "Подойдут видео, где ты в кадре." } });
    wrap({ initialTurns: [], initialProactive: { userId: "u3", facts } });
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
      initialFocusedNewChat: true,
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
    expect(screen.queryByTestId("assistant-typing")).toBeNull();
    expect(input).toHaveAttribute("placeholder", ru.assistantChat.placeholder);
    fireEvent.blur(input);
    expect(screen.queryByTestId("assistant-typing")).toBeNull();
    expect(screen.getByTestId("assistant-start-chips").querySelectorAll("button")).toHaveLength(2);
    expect(screen.getByTestId("assistant-start-unpack")).toHaveTextContent("Разобрать аккаунт");
    expect(screen.getByTestId("assistant-start-capabilities")).toHaveTextContent("Что ты умеешь?");
    expect(screen.getByTestId("chat-mode-trigger")).toBeVisible();
    fireEvent.keyDown(screen.getByTestId("chat-account-trigger"), { key: "Enter" });
    expect(await screen.findByTestId("chat-account-add")).toBeVisible();
    for (const id of ["assistant-start-utp", "assistant-starter", "assistant-typing", "capabilities", "assistant-start-plan", "chat-account-connect", "assistant-proactive", "mcp-status-badge", "mcp-status-badge-placeholder"]) {
      expect(screen.queryByTestId(id), id).not.toBeInTheDocument();
    }
    expect(onOpenSection).not.toHaveBeenCalled();
    expect(ask).not.toHaveBeenCalled();
    expect(requestAnalysis).not.toHaveBeenCalled();
  });

  it("показывает справку в ленте только по чипу и открывает конкретный редактор без модели", async () => {
    const onOpenCapability = vi.fn();
    wrap({ initialTurns: [], initialFocusedNewChat: true, onOpenCapability });
    expect(screen.queryByTestId("assistant-focused-reply")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Что ты умеешь?" }));
    const reply = screen.getByTestId("assistant-start-capability-reply");
    expect(reply).toContainElement(screen.getByText("Вот что можно сделать в xReels."));
    expect(reply.querySelectorAll("details")).toHaveLength(6);
    expect(reply.querySelectorAll("details[open]")).toHaveLength(0);
    fireEvent.click(screen.getByText("Создать контент"));
    fireEvent.click(screen.getByRole("button", { name: "Картинки" }));
    expect(onOpenCapability).toHaveBeenCalledExactlyOnceWith({ type: "kind", kind: "images" });
    expect(ask).not.toHaveBeenCalled();
    expect(screen.queryByTestId("oki-billing")).not.toBeInTheDocument();
  });

  it("показывает справку в колонке поля, оставляет статический пример и возвращает фокус по Escape", async () => {
    wrap({ initialTurns: [], initialFocusedNewChat: true });
    const input = screen.getByTestId("assistant-input");
    const trigger = screen.getByRole("button", { name: "Что ты умеешь?" });
    expect(screen.getByTestId("assistant-typing")).toBeInTheDocument();
    fireEvent.click(trigger);
    const reply = screen.getByRole("region", { name: "Ответ OKI" });
    expect(screen.getByTestId("assistant-focused-start")).toContainElement(reply);
    expect(screen.getByTestId("assistant-focused-start")).toContainElement(input);
    expect(reply).toContainElement(screen.getByRole("heading", { name: "Вот что можно сделать в xReels." }));
    expect(input).toHaveValue("");
    expect(input).toHaveAccessibleName(ru.assistantChat.placeholder);
    expect(input).toHaveAttribute("placeholder", ru.assistantChat.start.focusedExamples[0]);
    expect(screen.queryByTestId("assistant-typing")).not.toBeInTheDocument();
    await waitFor(() => expect(reply).toHaveFocus());
    fireEvent.keyDown(reply, { key: "Escape" });
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("region", { name: "Ответ OKI" })).not.toBeInTheDocument();
    expect(input).toHaveAttribute("placeholder", ru.assistantChat.placeholder);
    expect(screen.queryByTestId("assistant-typing")).not.toBeInTheDocument();
    expect(ask).not.toHaveBeenCalled();
  });

  it("кнопка разбора без Instagram даёт варианты и не запускает чужой разбор", () => {
    const onOpenSection = vi.fn();
    wrap({ initialTurns: [], initialFocusedNewChat: true, onOpenSection, socialAccounts: [{ id: "tt-a", platform: "tiktok", username: "qa" }] });
    fireEvent.click(screen.getByRole("button", { name: "Разобрать аккаунт" }));
    expect(screen.getByTestId("assistant-focused-reply")).toHaveTextContent("Чтобы разобрать аккаунт, подключи Instagram");
    expect(screen.getByRole("button", { name: "Рассказать о продукте" })).toBeVisible();
    expect(onOpenSection).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Подключить аккаунт" }));
    expect(onOpenSection).toHaveBeenCalledExactlyOnceWith("socials");
    expect(ask).not.toHaveBeenCalled();
    expect(requestAnalysis).not.toHaveBeenCalled();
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
    act(() => notifyOkiConversationChanged({ id: "previous-empty" }));
    expect(await screen.findByTestId("assistant-start-utp")).toBeVisible();
    expect(screen.queryByTestId("assistant-focused-start")).toBeNull();
  });

  it("выбор старого чата из меню отменяет отложенный упрощённый экран до загрузки ленты", () => {
    const cabinet = readFileSync("src/routes/_authenticated/cabinet.tsx", "utf8");
    const menu = cabinet.slice(cabinet.indexOf("<OkiChatList"), cabinet.indexOf("onPicked={after}"));
    expect(menu).toMatch(/onOpenChat=\{\(\) => \{\s*setFocusNewChatOnMount\(false\)/);
  });

  it("на новом экране Enter отправляет, Shift+Enter и ввод через IME не отправляют", async () => {
    ask.mockResolvedValue({ ok: true, intent: "help", answer: { kind: "text", text: "Готов ответ." } });
    wrap({ initialTurns: [], initialFocusedNewChat: true });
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

  it("плашка подписки - оплату; «+» открывает меню вложений", async () => {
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
    expect(screen.getByTestId("assistant-start-plan").textContent).toContain("1\u00a0590\u00a0₽");
    fireEvent.click(screen.getByTestId("assistant-start-plan-pay"));
    expect(onOpenSection).toHaveBeenLastCalledWith("subscription");
  });

  it("с активной подпиской плашки тарифа нет", () => {
    wrap({ initialTurns: [], plan: "active" });
    expect(screen.queryByTestId("assistant-start-plan")).toBeNull();
  });

  it("в поле ввода стартового экрана пример печатается по буквам, при фокусе анимация останавливается", () => {
    vi.useFakeTimers();
    try {
      wrap({ initialTurns: [] });
      expect(screen.getByTestId("assistant-input").getAttribute("placeholder")).toBe("");
      for (let i = 0; i < 8; i++) {
        act(() => {
          vi.advanceTimersByTime(46);
        });
      }
      const part = (screen.getByTestId("assistant-typing").textContent ?? "").replace(/\u00a0/g, "").trim();
      expect(part.length).toBeGreaterThan(3);
      expect(ru.assistantChat.start.examples[0]?.startsWith(part.slice(0, 4))).toBe(true);
      fireEvent.focus(screen.getByTestId("assistant-input"));
      expect(screen.queryByTestId("assistant-typing")).toBeNull();
      expect(screen.getByTestId("assistant-input").getAttribute("placeholder")).toBe(ru.assistantChat.placeholder);
      expect(ru.assistantChat.placeholder).toBe("Сообщение OKI");
    } finally {
      vi.useRealTimers();
    }
  });

  it("при вводе текста в поле стартового экрана подсказка-печатная машинка не показывается", () => {
    wrap({ initialTurns: [] });
    fireEvent.change(screen.getByTestId("assistant-input"), { target: { value: "привет" } });
    fireEvent.blur(screen.getByTestId("assistant-input"));
    expect(screen.queryByTestId("assistant-typing")).toBeNull();
  });

  it("отказ по тарифу в ответе - карточка тарифа вместо текста ошибки", async () => {
    ask.mockResolvedValue({ ok: false, error: "Полная память доступна с подпиской. Оформи её." });
    const onOpenSection = vi.fn();
    wrap({ initialTurns: [], onOpenSection });
    fireEvent.change(screen.getByTestId("assistant-input"), { target: { value: "начнём память" } });
    fireEvent.click(screen.getByTestId("assistant-send"));
    fireEvent.click(await screen.findByTestId("plan-limit-pay"));
    expect(onOpenSection).toHaveBeenCalledWith("subscription");
  });
});

describe("лимит вопросов к OKI", () => {
  it("срок вместо «попробуй завтра» и строка про MCP с кнопкой", async () => {
    ask.mockResolvedValue({
      ok: false,
      error: "На сегодня лимит вопросов исчерпан - 15 в день. Новые вопросы откроются через 3 ч 20 мин.",
    });
    const onOpenSection = vi.fn();
    wrap({ initialTurns: [], onOpenSection });
    fireEvent.change(screen.getByTestId("assistant-input"), { target: { value: "привет, помоги" } });
    fireEvent.click(screen.getByTestId("assistant-send"));
    const block = await screen.findByTestId("chat-limit-mcp");
    expect(block.textContent).toContain("Подключи MCP - это твоя подписка ChatGPT, Grok или Claude");
    expect(screen.getByText(/откроются через 3 ч 20 мин/)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/завтра|—/);
    fireEvent.click(screen.getByTestId("chat-limit-mcp-button"));
    expect(onOpenSection).toHaveBeenCalledWith("mcp");
  });
});

describe("лимит длины запроса к OKI", () => {
  it("счётчик появляется ближе к лимиту, отправить больше нельзя", () => {
    wrap({ initialTurns: [] });
    const input = screen.getByTestId("assistant-input") as HTMLTextAreaElement;
    expect(input.maxLength).toBe(2000);
    expect(screen.queryByTestId("char-counter")).toBeNull();
    fireEvent.change(input, { target: { value: "а".repeat(1700) } });
    expect(screen.getByTestId("char-counter").textContent).toBe("1700 / 2000");
    expect((screen.getByTestId("assistant-send") as HTMLButtonElement).disabled).toBe(false);
  });
});

describe("свечение стартового экрана", () => {
  it("есть слой свечения без фиолетовых токенов", () => {
    wrap({ initialTurns: [] });
    const glow = screen.getByTestId("assistant-glow");
    // jsdom не разбирает color-mix, поэтому проверяем наличие слоя и отсутствие цветных токенов в разметке.
    expect(glow.getAttribute("aria-hidden")).toBe("true");
    expect(glow.outerHTML).not.toMatch(/reel-|violet|purple|indigo|fuchsia/);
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

describe("стартовый экран по образцу: шапка аккаунта и вкладка MCP", () => {
  it("шапка показывает «Нет аккаунта», меню аккаунта открывается, есть кнопка подключения", () => {
    wrap({ initialTurns: [] });
    expect(screen.getByTestId("chat-account-current").textContent).toBe("Нет аккаунта");
    expect(screen.getByTestId("chat-account-connect").textContent).toBe("Подключи аккаунт");
    fireEvent.keyDown(screen.getByTestId("chat-account-trigger"), { key: "Enter" });
    expect(screen.getByTestId("chat-account-add").textContent).toContain("Добавить аккаунт");
    expect(screen.getByTestId("chat-account-none").textContent).toContain("Без аккаунта");
  });
  it("не предлагает повторно подключить аккаунт в шапке; добавить ещё можно из меню", () => {
    wrap({ initialTurns: [], socialAccounts: [{ id: "ig-1", platform: "instagram", username: "test_account" }] });
    expect(screen.queryByTestId("chat-account-connect")).toBeNull();
    fireEvent.keyDown(screen.getByTestId("chat-account-trigger"), { key: "Enter" });
    expect(screen.getByTestId("chat-account-add")).toBeTruthy();
  });

  it("в поле ввода есть селектор режима с иконкой искры", () => {
    wrap({ initialTurns: [] });
    expect(screen.getByTestId("chat-mode-trigger")).toBeTruthy();
  });
});

describe("стартовый экран «Чата» - скидка в чёрном блоке «Подписка xReels»", () => {
  it("зачёркнутая 3 180 ₽ перед 1 590 ₽, бейдж «скидка 50%» и «Цена действует в декабре»", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T12:00:00+03:00"));
    try {
      wrap({ initialTurns: [], plan: "demo" });
      const block = screen.getByTestId("assistant-start-plan");
      expect(screen.getByTestId("assistant-start-plan-old").textContent).toBe("3\u00a0180\u00a0₽");
      expect(block.textContent).toContain("Подписка xReels - 3\u00a0180\u00a0₽ 1\u00a0590\u00a0₽ в месяц");
      const d = screen.getByTestId("assistant-start-plan-discount");
      expect(d.textContent).toContain("скидка 50%");
      expect(d.textContent).toContain("Цена действует в декабре");
      expect(block.textContent).not.toMatch(/—/);
    } finally {
      vi.useRealTimers();
    }
  });

  it("в 31.12.2026 23:59 МСК скидка в блоке ещё видна, через секунду - уже нет", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-12-31T23:59:00+03:00"));
      wrap({ initialTurns: [], plan: "demo" });
      expect(screen.getByTestId("assistant-start-plan-old")).toBeTruthy();
      expect(screen.getByTestId("assistant-start-plan-discount")).toBeTruthy();
      cleanup();
      vi.setSystemTime(new Date("2026-12-31T23:59:01+03:00"));
      wrap({ initialTurns: [], plan: "demo" });
      expect(screen.queryByTestId("assistant-start-plan-old")).toBeNull();
      expect(screen.queryByTestId("assistant-start-plan-discount")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("после 31.12.2026 23:59 МСК скидка в блоке прячется", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-01T00:05:00+03:00"));
    try {
      wrap({ initialTurns: [], plan: "demo" });
      expect(screen.queryByTestId("assistant-start-plan-old")).toBeNull();
      expect(screen.queryByTestId("assistant-start-plan-discount")).toBeNull();
      expect(screen.getByTestId("assistant-start-plan").textContent).toContain("Подписка xReels - 1\u00a0590\u00a0₽ в месяц");
    } finally {
      vi.useRealTimers();
    }
  });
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
