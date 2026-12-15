import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/lib/cabinet-help.functions", () => ({ askCabinetHelp: vi.fn() }));
vi.mock("@/lib/chat-proactive.functions", () => ({ getChatProactiveState: vi.fn(async () => null) }));
vi.mock("@/lib/onboarding-chat.functions", () => ({
  getChatHelpTurns: vi.fn(async () => ({ ok: true, helpTurns: [] })),
}));
vi.mock("@/lib/oki-sales.functions", () => ({ getOkiSalesContext: vi.fn(async () => null) }));
const brief = vi.hoisted(() => ({ value: { show: true, started: false, userId: "u9" } as { show: boolean; started: boolean; userId: string } }));
vi.mock("@/lib/author-unpack.functions", () => ({
  getAuthorUnpackBrief: vi.fn(async () => brief.value),
  getAuthorUnpack: vi.fn(),
  startAuthorUnpack: vi.fn(),
  answerAuthorUnpack: vi.fn(),
  buildAuthorProfile: vi.fn(),
  confirmAuthorProfile: vi.fn(),
  continueToFullUnpack: vi.fn(),
  generateAuthorKit: vi.fn(),
}));
vi.mock("@/lib/oki-voice.functions", () => ({
  getOkiVoiceStatus: vi.fn(async () => ({ available: false })),
  transcribeOkiSpeech: vi.fn(),
}));

import { AssistantChat } from "@/components/cabinet/AssistantChat";
import { OkiWelcome, OkiWelcomeGate } from "@/components/cabinet/OkiWelcome";
import { LangProvider } from "@/lib/i18n";
import { WELCOME_EN, WELCOME_RU, parseWelcome, shouldWelcome, welcomeStorageKey } from "@/lib/oki-welcome";
import { askCabinetHelp } from "@/lib/cabinet-help.functions";
import { startInChatAnswer } from "@/lib/cabinet-help";
import { salesTextOk } from "@/lib/oki-sales";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  brief.value = { show: true, started: false, userId: "u9" };
});

const wrap = (node: React.ReactNode) => render(<LangProvider initialLang="ru" initialSource="saved">{node}</LangProvider>);

describe("первое знакомство с OKI (1.238)", () => {
  it("тексты: три пути, только реальные функции, про платное ни слова, ты, короткое тире", () => {
    for (const w of [WELCOME_RU, WELCOME_EN]) {
      const all = [w.text, ...Object.values(w.choices), ...Object.values(w.replies)].join(" ");
      expect(all).not.toMatch(/подписк|платн|тариф|₽|plan\b|paid|subscription/i);
      expect(all).not.toMatch(/[—–]|Производств|Workshop/i);
      expect(Object.keys(w.choices)).toHaveLength(3);
      expect(salesTextOk(all)).toBe(true);
    }
    expect(WELCOME_RU.text).toMatch(/Привет, я OKI/);
    expect(WELCOME_RU.text).toMatch(/Хочешь делать сам - делай/);
    expect(WELCOME_RU.text).toMatch(/подскажу/);
    expect(WELCOME_RU.choices.forme).toBe("Сделай за меня");
  });

  it("shouldWelcome: только новому, один раз, «Позже» - до завтра", () => {
    const fresh = { show: true, started: false };
    const now = 1_800_000_000_000;
    expect(shouldWelcome(parseWelcome(null), fresh, now)).toBe(true);
    expect(shouldWelcome(parseWelcome(null), { show: true, started: true }, now)).toBe(false);
    expect(shouldWelcome(parseWelcome(null), { show: false, started: false }, now)).toBe(false);
    expect(shouldWelcome({ choice: "self", laterUntil: 0 }, fresh, now)).toBe(false);
    expect(shouldWelcome({ choice: null, laterUntil: now + 1000 }, fresh, now)).toBe(false);
    expect(shouldWelcome({ choice: null, laterUntil: now - 1 }, fresh, now)).toBe(true);
    expect(parseWelcome("{oops")).toEqual({ choice: null, laterUntil: 0 });
  });

  it("«Познакомимся» открывает память и запоминает выбор", () => {
    const open = vi.fn();
    wrap(<OkiWelcome userId="u9" variant="chat" onOpenSection={open} />);
    fireEvent.click(screen.getByTestId("oki-welcome-meet"));
    expect(open).toHaveBeenCalledWith("unpack");
    expect(parseWelcome(window.localStorage.getItem(welcomeStorageKey("u9"))).choice).toBe("meet");
  });

  it("«Сделай за меня» - ответ OKI и кнопка начала знакомства; «Разберусь сам» - подсказка про «Чат»", () => {
    const open = vi.fn();
    wrap(<OkiWelcome userId="u9" variant="cabinet" onOpenSection={open} />);
    fireEvent.click(screen.getByTestId("oki-welcome-forme"));
    expect(screen.getByTestId("oki-welcome-reply").textContent).toContain("веду тебя я");
    expect(screen.queryByTestId("oki-welcome-choices")).toBeNull();
    fireEvent.click(screen.getByTestId("oki-welcome-go"));
    expect(open).toHaveBeenCalledWith("unpack");
    cleanup();
    wrap(<OkiWelcome userId="u9" variant="cabinet" onOpenSection={open} />);
    fireEvent.click(screen.getByTestId("oki-welcome-self"));
    expect(screen.getByTestId("oki-welcome-reply").textContent).toContain("подскажу");
    fireEvent.click(screen.getByTestId("oki-welcome-go"));
    expect(open).toHaveBeenLastCalledWith("chat");
  });

  it("первый экран: новому человеку OKI пишет первым; после выбора больше не показывается", async () => {
    wrap(<OkiWelcomeGate onOpenSection={vi.fn()} />);
    await waitFor(() => expect(screen.getByTestId("oki-welcome")).toBeTruthy());
    fireEvent.click(screen.getByTestId("oki-welcome-self"));
    cleanup();
    wrap(<OkiWelcomeGate onOpenSection={vi.fn()} />);
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByTestId("oki-welcome")).toBeNull();
  });

  it("не показывается тем, кто уже начал память", async () => {
    brief.value = { show: true, started: true, userId: "u9" };
    wrap(<OkiWelcomeGate onOpenSection={vi.fn()} />);
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByTestId("oki-welcome")).toBeNull();
  });

  it("«Чат»: вместо двух приветствий одно - OKI, общего «Я помощник» нет", async () => {
    wrap(<AssistantChat />);
    // 1.481: приветствий больше нет - вместо них подсказки под полем ввода.
    await waitFor(() => expect(screen.getAllByTestId("assistant-starter").length).toBeGreaterThan(0));
    expect(screen.queryByTestId("oki-first-run")).toBeNull();
    expect(screen.queryByTestId("oki-welcome")).toBeNull();
    expect(screen.queryByTestId("assistant-greeting")).toBeNull();
    expect(screen.queryByTestId("assistant-oki")).toBeNull();
  });

  it("«Чат» после выбора пути: короткое приглашение к знакомству без повторного «Привет»", async () => {
    window.localStorage.setItem(welcomeStorageKey("u9"), JSON.stringify({ choice: "self", laterUntil: 0 }));
    wrap(<AssistantChat />);
    // 1.481: приветствий больше нет - вместо них подсказки под полем ввода.
    await waitFor(() => expect(screen.getAllByTestId("assistant-starter").length).toBeGreaterThan(0));
    expect(screen.queryByTestId("oki-first-run")).toBeNull();
    expect(screen.queryByTestId("oki-welcome")).toBeNull();
    expect(screen.queryByTestId("assistant-oki")).toBeNull();
  });
});

describe("Начало в чате без второго маршрута", () => {
  it.each([false, true])("реплика новичка без Instagram, знакомство начато: %s", async (started) => {
    brief.value = { show: true, started, userId: "u9" };
    const question = "Привет что делать";
    vi.mocked(askCabinetHelp).mockResolvedValueOnce({ ok: true, intent: "help", answer: startInChatAnswer(question)! });
    wrap(<AssistantChat initialProactive={{userId: "u9", facts: {
      direction: true, backings: 0, reels: 0, awaiting: 0, socials: 0, keywordBots: 0,
    }}} />);
    fireEvent.change(await screen.findByTestId("assistant-input"), { target: { value: question } });
    fireEvent.click(screen.getByTestId("assistant-send"));
    expect(await screen.findByTestId("oki-guidance-action")).toHaveTextContent("Распаковка продукта");
    expect(screen.queryByTestId("oki-welcome")).toBeNull();
    expect(screen.queryByTestId("assistant-oki")).toBeNull();
    expect(screen.queryByTestId("assistant-proactive")).toBeNull();
    expect(screen.getByTestId("assistant-feed")).not.toHaveTextContent(/Производств|память/i);
  });

  it("подсказка из истории с Instagram не конкурирует с предложением загрузить подложки", async () => {
    const user = "Привет что делать";
    const account = { platform: "instagram" as const, username: "test", id: "ig" };
    wrap(<AssistantChat socialAccounts={[account]} initialTurns={[
      { id: "help", at: 123, user, answer: startInChatAnswer(user, account)! },
    ]} initialProactive={{ userId: "u9", facts: {
      direction: true, backings: 0, reels: 0, awaiting: 0, socials: 1, keywordBots: 0,
    }}} />);
    expect(await screen.findByTestId("oki-guidance-action")).toHaveTextContent("Разбор аккаунта");
    expect(screen.queryByTestId("assistant-proactive")).toBeNull();
    expect(screen.getByTestId("assistant-feed")).not.toHaveTextContent(/Производств|память/i);
  });
});
