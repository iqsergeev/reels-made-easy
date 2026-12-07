import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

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
  it("пустой чат: приветствие, частые вопросы и поле ввода, без шагов распаковки", async () => {
    const { onReady } = wrap();
    await waitFor(() => expect(onReady).toHaveBeenCalled());
    expect(screen.getByTestId("assistant-greeting").textContent).toContain("Я помощник");
    expect(screen.getByTestId("assistant-suggestions")).toBeTruthy();
    expect(screen.getByTestId("assistant-input")).toBeTruthy();
    const all = screen.getByTestId("assistant-chat").textContent ?? "";
    expect(all).not.toMatch(/распаков|Шаг \d|чем занимаешься/i);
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

  it("на «Хай» помощник здоровается и предлагает Цех, без гейта по распаковке", async () => {
    ask.mockResolvedValue({
      ok: true,
      intent: "help",
      answer: { kind: "text", text: casualHelpText("Хай", { nicheEmpty: true }) },
    });
    wrap({ initialTurns: [] });
    fireEvent.change(screen.getByTestId("assistant-input"), { target: { value: "Хай" } });
    fireEvent.click(screen.getByTestId("assistant-send"));
    await waitFor(() => expect(screen.getByTestId("assistant-feed").textContent).toContain("Привет"));
    const feed = screen.getByTestId("assistant-feed").textContent ?? "";
    expect(feed).toContain("Цех");
    expect(feed).toMatch(/распаковк/i);
    expect(feed).not.toMatch(/сначала сделай распаковку|потом отвечу на всё/i);
    expect(feed).not.toMatch(/[—–]/);
  });

  it("приветствие и запасной ответ: распаковка по желанию, раздел называется «Распаковка»", () => {
    expect(isGreeting("Хай")).toBe(true);
    expect(isGreeting("Привет!")).toBe(true);
    expect(isGreeting("Как собрать ролик?")).toBe(false);
    const hi = casualHelpText("Хай", { nicheEmpty: true });
    expect(hi).toContain("Привет");
    expect(hi).toContain("(cabinet:studio)");
    expect(hi).toContain("(cabinet:unpack)");
    expect(hi).toMatch(/по желанию/);
    expect(hi).not.toMatch(/сначала сделай распаковку|потом отвечу|направление/i);
    expect(looksLikeUnpackGate("Сначала сделай распаковку - потом отвечу на всё остальное. Какое у тебя направление?")).toBe(true);
    expect(looksLikeUnpackGate("Начни с Цеха: загрузи видео.")).toBe(false);
    const rewritten = rewriteDirectionToNiche("Какое у тебя направление? Открой раздел «Направление».");
    expect(rewritten).toContain("ниша");
    expect(rewritten).toContain("«Распаковка»");
    expect(fallbackHelpText("Хай")).toContain("Привет");
  });

  it("кабинет: главный экран - «Цех», чат - отдельный раздел, онбординг-чата нет", () => {
    const cab = readFileSync("src/routes/_authenticated/cabinet.tsx", "utf8");
    expect(cab).toContain('useState<Screen>("start")');
    expect(cab).toContain("<AssistantChat");
    expect(cab).not.toContain("<OnboardingChat");
    expect(cab).not.toContain("<UnpackGateCard");
    expect(cab).not.toContain("<UnpackBanner");
    const chat = cab.indexOf('id: "chat"');
    const studio = cab.indexOf('id: "studio"');
    const library = cab.indexOf('id: "library"');
    expect(chat).toBeGreaterThan(-1);
    expect(chat).toBeLessThan(studio);
    expect(studio).toBeLessThan(library);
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
    await waitFor(() => expect(screen.getByTestId("assistant-greeting")).toBeTruthy());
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
