import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const ask = vi.fn();
vi.mock("@/lib/cabinet-help.functions", () => ({ askCabinetHelp: (a: unknown) => ask(a) }));
vi.mock("@/lib/oki-voice-help-client", () => ({
  askCabinetHelpMaybeVoice: (a: { question: string }) => ask(a),
}));
vi.mock("@/lib/chat-proactive.functions", () => ({ getChatProactiveState: vi.fn(async () => null) }));
vi.mock("@/lib/onboarding-chat.functions", () => ({
  getChatHelpTurns: vi.fn(async () => ({ ok: true, helpTurns: [] })),
}));
vi.mock("@/lib/oki-voice.functions", () => ({
  getOkiVoiceStatus: vi.fn(async () => ({ available: false })),
  transcribeOkiSpeech: vi.fn(),
}));

const base = vi.hoisted(() => ({
  ok: true,
  available: true,
  started: false,
  stage: "quick",
  mode: "full",
  draft: false,
  expressLimit: 6,
  canFull: true,
  status: "interview",
  current: null,
  progress: { done: 0, total: 7 },
  history: [] as unknown[],
  profile: null,
  confirmed: false,
  needsProfile: false,
  deepLeft: 0,
  scenarios: [],
  firstScenario: 0,
  scenariosAt: null,
  kit: null,
  backings: 0,
}));
const fns = vi.hoisted(() => ({
  getAuthorUnpack: vi.fn(),
  startAuthorUnpack: vi.fn(),
  answerAuthorUnpack: vi.fn(),
}));
vi.mock("@/lib/author-unpack.functions", () => ({
  getAuthorUnpackBrief: vi.fn(async () => ({ show: true, started: false, userId: "u1" })),
  getAuthorUnpack: fns.getAuthorUnpack,
  startAuthorUnpack: fns.startAuthorUnpack,
  answerAuthorUnpack: fns.answerAuthorUnpack,
  buildAuthorProfile: vi.fn(),
  confirmAuthorProfile: vi.fn(),
  continueToFullUnpack: vi.fn(),
  generateAuthorKit: vi.fn(),
}));

import { AssistantChat } from "@/components/cabinet/AssistantChat";
import { LangProvider } from "@/lib/i18n";

afterEach(() => {
  cleanup();
  ask.mockReset();
  Object.values(fns).forEach((f) => f.mockReset());
  window.localStorage.clear();
});

const wrap = (props: Partial<React.ComponentProps<typeof AssistantChat>> = {}) =>
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <AssistantChat {...props} />
    </LangProvider>,
  );

describe("«Обновить память» прямо в чате", () => {
  it("строка под полем запускает интервью в этом же чате: вопросы OKI карточками, ответ уходит в ту же серверную функцию, раздел не открывается", async () => {
    const onOpenSection = vi.fn();
    const q1 = { topic: "about", text: "Расскажи коротко, кто ты и чем занимаешься?", followup: false };
    fns.getAuthorUnpack.mockResolvedValue({ ...base });
    fns.startAuthorUnpack.mockResolvedValue({ ...base, started: true, current: q1 });
    fns.answerAuthorUnpack.mockResolvedValue({
      ...base,
      started: true,
      history: [{ topic: "about", question: q1.text, answer: "Я тренер", followup: false }],
      current: { topic: "client", text: "Кто твой идеальный клиент?", followup: false },
      progress: { done: 1, total: 7 },
    });
    wrap({ initialTurns: [], onOpenSection });
    fireEvent.click(screen.getByTestId("assistant-start-unpack"));
    // Выбор режима - быстрые ответы-кнопки в самом чате.
    fireEvent.click(await screen.findByTestId("chat-unpack-full"));
    expect(await screen.findByText(q1.text)).toBeTruthy();
    expect(fns.startAuthorUnpack).toHaveBeenCalledWith({ data: { lang: "ru", mode: "full" } });
    // Ответ - в поле ввода чата.
    fireEvent.change(screen.getByTestId("assistant-input"), { target: { value: "Я тренер" } });
    fireEvent.submit(screen.getByTestId("assistant-input").closest("form")!);
    await waitFor(() =>
      expect(fns.answerAuthorUnpack).toHaveBeenCalledWith({ data: { answer: "Я тренер", skip: false, lang: "ru" } }),
    );
    expect(await screen.findByText("Кто твой идеальный клиент?")).toBeTruthy();
    // Ответ человека не ушёл помощнику, и страница раздела «Распаковка» не открывалась.
    expect(ask).not.toHaveBeenCalled();
    expect(onOpenSection).not.toHaveBeenCalled();
    expect(screen.getByTestId("assistant-pill").textContent).toContain("OKI");
  });
});

describe("заглушка OKI без подписки", () => {
  it("сервер ответил blocked: сообщение остаётся, карточка с кнопками, «Оформить подписку» открывает экран подписки", async () => {
    const onPickSubscription = vi.fn();
    const onOpenSection = vi.fn();
    ask.mockResolvedValue({ ok: false, error: "x", blocked: "subscription" });
    wrap({ initialTurns: [], onPickSubscription, onOpenSection });
    fireEvent.change(screen.getByTestId("assistant-input"), { target: { value: "Собери рилс" } });
    fireEvent.submit(screen.getByTestId("assistant-start-form"));
    const card = await screen.findByTestId("oki-block");
    expect(card.textContent).toContain("Чтобы OKI отвечал, оформи подписку");
    expect(screen.getByTestId("oki-block-pick").textContent).toBe("Оформить подписку");
    expect(card.textContent).not.toMatch(/тариф|—/i);
    expect(screen.getByText("Собери рилс")).toBeTruthy();
    fireEvent.click(screen.getByTestId("oki-block-pick"));
    expect(onPickSubscription).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId("oki-block-more"));
    expect(onOpenSection).toHaveBeenLastCalledWith("subscription");
  });
  it("ИИ не настроен: «Настройка OKI не завершена» и кнопка в подключение MCP", async () => {
    const onOpenSection = vi.fn();
    ask.mockResolvedValue({ ok: false, error: "x", blocked: "not_configured" });
    wrap({ initialTurns: [], onOpenSection });
    fireEvent.change(screen.getByTestId("assistant-input"), { target: { value: "Привет, помоги" } });
    fireEvent.submit(screen.getByTestId("assistant-start-form"));
    const card = await screen.findByTestId("oki-block");
    expect(card.textContent).toContain("Настройка OKI не завершена");
    fireEvent.click(screen.getByTestId("oki-block-setup"));
    expect(onOpenSection).toHaveBeenLastCalledWith("mcp");
  });
});
