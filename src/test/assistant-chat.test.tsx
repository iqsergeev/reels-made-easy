import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const ask = vi.fn();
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

import { AssistantChat } from "@/components/cabinet/AssistantChat";
import { resetOkiVoiceAvailability } from "@/components/cabinet/OkiVoiceControls";
import { endOkiVoiceSession, resetOkiVoiceSession } from "@/lib/oki-voice-session";
import { LangProvider } from "@/lib/i18n";
import { ru } from "@/lib/cabinet-i18n/ru";
import { casualHelpText, fallbackHelpText, isGreeting, looksLikeUnpackGate, mentionsProvider, rewriteDirectionToNiche } from "@/lib/cabinet-help";
import { isChatSectionId } from "@/lib/cabinet-chat-links";

afterEach(() => {
  cleanup();
  ask.mockReset();
  voiceStatus.mockReset();
  voiceStatus.mockResolvedValue({ available: false });
  window.localStorage.clear();
  resetOkiVoiceAvailability();
});

function wrap(props: Partial<React.ComponentProps<typeof AssistantChat>> = {}) {
  const onReady = vi.fn();
  render(
    <LangProvider initialLang="ru" initialSource="saved">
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
    expect(screen.getByTestId("assistant-start").textContent).toContain("OKI");
    expect(screen.getByTestId("assistant-start-subtitle").textContent).toBe("контент-ассистент");
    expect(screen.getByTestId("assistant-start-unpack").textContent).toContain("Обновить память");
    expect(screen.queryByTestId("assistant-start-video")).toBeNull();
    expect(screen.getByTestId("assistant-start-chips").querySelectorAll("button").length).toBe(1);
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

  it("запрос не дошёл до сервера: вместо голой ошибки - первые шаги со ссылкой на «Цех»", async () => {
    ask.mockRejectedValue(new Error("network"));
    wrap({ initialTurns: [] });
    fireEvent.change(screen.getByTestId("assistant-input"), { target: { value: "Не понимаю, что делать" } });
    fireEvent.click(screen.getByTestId("assistant-send"));
    await waitFor(() => expect(screen.getByTestId("assistant-feed").textContent).toContain("Начни с"));
    const feed = screen.getByTestId("assistant-feed").textContent ?? "";
    expect(feed).not.toContain(ru.assistantChat.error);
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
    expect(fallbackHelpText("Не понимаю, что делать")).toContain("(cabinet:studio)");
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
    expect(feed).toContain("Цех");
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

describe("голос OKI в чате", () => {
  it("если голос доступен, в чате есть озвучка и кнопка «Поговорить с OKI»", async () => {
    voiceStatus.mockResolvedValue({ available: true });
    wrap({ initialTurns: [] });
    expect(await screen.findByTestId("oki-talk")).toBeTruthy();
    expect(screen.queryByTestId("oki-autoplay")).toBeNull();
    expect(screen.queryByTestId("oki-speak")).toBeNull();
    const all = screen.getByTestId("assistant-chat").textContent ?? "";
    expect(all).not.toMatch(/elevenlabs|zernio/i);
  });
});

describe("стартовый экран чата", () => {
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
    // Пустое поле: справа круглая кнопка волны (OKI), «Отправить» появляется, когда есть текст.
    expect(screen.queryByTestId("assistant-send")).toBeNull();
    expect(screen.getByTestId("assistant-start-plus").className).toContain("size-11");
    fireEvent.change(screen.getByTestId("assistant-input"), { target: { value: "привет" } });
    const send = screen.getByTestId("assistant-send");
    expect(send.className).toContain("size-11");
  });
});

describe("кнопки OKI в поле ввода: помощник выкл/вкл", () => {
  const w = window as Window & { webkitSpeechRecognition?: unknown };
  beforeAll(() => {
    w.webkitSpeechRecognition = class {};
  });
  afterAll(() => {
    delete w.webkitSpeechRecognition;
  });
  afterEach(() => {
    resetOkiVoiceSession();
  });

  it("OKI выключен: круглая кнопка волны с подсказкой «Включить OKI» и микрофон диктовки рядом", async () => {
    voiceStatus.mockResolvedValue({ available: true });
    wrap({ initialTurns: [] });
    const talk = await screen.findByTestId("oki-talk");
    expect(talk.textContent).toContain("Включить OKI");
    expect(talk.getAttribute("title")).toBe("Включить голосового помощника OKI");
    expect(talk.getAttribute("aria-label")).toBe("Включить голосового помощника OKI");
    expect(screen.queryByTestId("voice-mic")).toBeTruthy();
    expect(screen.queryByTestId("oki-autoplay")).toBeNull();
    expect(talk.textContent).not.toContain("—");
  });

  it("включаем OKI: появляются звук и микрофон, кнопка включения уходит; выключаем - обратно", async () => {
    voiceStatus.mockResolvedValue({ available: true });
    wrap({ initialTurns: [] });
    fireEvent.click(await screen.findByTestId("oki-talk"));
    expect(await screen.findByTestId("oki-autoplay")).toBeTruthy();
    expect(screen.getByTestId("voice-mic")).toBeTruthy();
    expect(screen.queryByTestId("oki-talk")).toBeNull();
    act(() => endOkiVoiceSession());
    const talk = await screen.findByTestId("oki-talk");
    expect(talk.textContent).toContain("Включить OKI");
    expect(screen.queryByTestId("voice-mic")).toBeTruthy();
    expect(screen.queryByTestId("oki-autoplay")).toBeNull();
  });

  it("голос OKI недоступен: диктовка остаётся, кнопки включения нет", async () => {
    voiceStatus.mockResolvedValue({ available: false });
    wrap({ initialTurns: [] });
    expect(await screen.findByTestId("voice-mic")).toBeTruthy();
    expect(screen.queryByTestId("oki-talk")).toBeNull();
  });
});

describe("диктовка: после отправки поле пустое", () => {
  type FakeRec = {
    onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
    onend: (() => void) | null;
    aborted: boolean;
    stopped: boolean;
  };
  const instances: FakeRec[] = [];
  class FakeRecognition {
    lang = "";
    interimResults = false;
    continuous = false;
    onresult: FakeRec["onresult"] = null;
    onerror = null;
    onend: FakeRec["onend"] = null;
    aborted = false;
    stopped = false;
    constructor() {
      instances.push(this);
    }
    start() {}
    stop() {
      this.stopped = true;
    }
    abort() {
      this.aborted = true;
    }
  }
  const w = window as Window & { webkitSpeechRecognition?: unknown };
  const result = (text: string, isFinal: boolean) => ({
    results: [Object.assign([{ transcript: text }], { isFinal })] as unknown as ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>,
  });
  beforeAll(() => {
    w.webkitSpeechRecognition = FakeRecognition;
  });
  afterAll(() => {
    delete w.webkitSpeechRecognition;
  });
  beforeEach(() => {
    instances.length = 0;
    ask.mockReset();
    ask.mockResolvedValue({ ok: true, intent: "help", answer: { kind: "text", text: "Ответ" } });
  });

  const input = () => screen.getByTestId("assistant-input") as HTMLTextAreaElement;

  it("рабочий чат: надиктовал и отправил - поле пустое, поздний результат не возвращает текст", async () => {
    wrap({ initialTurns: [{ id: "t1", at: Date.now(), user: "Привет", answer: { kind: "text", text: "Здравствуй" } }] });
    fireEvent.click(await screen.findByTestId("voice-mic"));
    const rec = instances[0]!;
    act(() => rec.onresult?.(result("сделай мне хуки", false)));
    expect(input().value).toBe("сделай мне хуки");
    fireEvent.click(screen.getByTestId("assistant-send"));
    expect(input().value).toBe("");
    expect(rec.aborted).toBe(true);
    // Запоздалые события распознавания после отправки.
    act(() => rec.onresult?.(result("сделай мне хуки про кофе", true)));
    act(() => rec.onend?.());
    expect(input().value).toBe("");
  });

  it("стартовый экран: надиктовал и отправил - в рабочем чате поле пустое даже после позднего результата", async () => {
    wrap({ initialTurns: [] });
    fireEvent.click(await screen.findByTestId("voice-mic"));
    const rec = instances[0]!;
    act(() => rec.onresult?.(result("собери рилс", true)));
    expect(input().value).toBe("собери рилс");
    fireEvent.submit(screen.getByTestId("assistant-start-form"));
    expect(await screen.findByTestId("assistant-composer")).toBeTruthy();
    act(() => rec.onresult?.(result("собери рилс про кофе", true)));
    expect(input().value).toBe("");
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
