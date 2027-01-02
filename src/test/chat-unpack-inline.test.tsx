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

describe("«Обновить базу знаний о тебе» прямо в чате", () => {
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
    wrap({
      initialTurns: [{ id: "u1", at: 1, user: "Разобрать аккаунт", answer: { kind: "text", text: "Давай заполним базу знаний о тебе.", cta: "unpack" } }],
      onOpenSection,
    });
    fireEvent.click(screen.getByTestId("oki-guidance-action"));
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
    expect(screen.getByTestId("assistant-header").textContent).toContain("OKI");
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

describe("подписка и кредиты в чате OKI (1.483)", () => {
  it("кредиты закончились на подписке: кредитная карточка с 0 из 2 500, датой нового пакета, «Подключить MCP» и «Открыть «Подписку»» (без «Оформить подписку»)", async () => {
    const onOpenSection = vi.fn();
    ask.mockResolvedValue({
      ok: false,
      error: "x",
      blocked: "no_credits",
      account: { credits: 0, balance: 0, plan: "paid", allowance: 2500, periodEnd: "2027-01-15T09:00:00.000Z" },
    });
    wrap({ initialTurns: [], onOpenSection });
    fireEvent.change(screen.getByTestId("assistant-input"), { target: { value: "Как загрузить подложки?" } });
    fireEvent.submit(screen.getByTestId("assistant-start-form"));
    const card = await screen.findByTestId("oki-block");
    expect(card.textContent).toContain("Кредиты по подписке на этот месяц закончились.");
    expect(card.textContent).not.toMatch(/15 в день|15 вопросов|тариф|—/i);
    const details = screen.getByTestId("oki-block-credits-details").textContent ?? "";
    expect(details).toContain("Подписка xReels · Осталось 0 из 2 500");
    expect(details).toContain("Новый пакет придёт 15.01");
    expect(screen.queryByTestId("oki-block-pick")).toBeNull();
    expect(screen.getByTestId("oki-block-mcp").textContent).toBe("Подключить MCP");
    expect(screen.getByTestId("oki-block-credits").textContent).toBe("Открыть «Подписку»");
    fireEvent.click(screen.getByTestId("oki-block-mcp"));
    expect(onOpenSection).toHaveBeenLastCalledWith("mcp");
    fireEvent.click(screen.getByTestId("oki-block-credits"));
    expect(onOpenSection).toHaveBeenLastCalledWith("subscription");
  });
  it("без подписки (демо): «Стартовые 100 кредитов закончились», кнопки «Оформить подписку» и «Подключить MCP»", async () => {
    const onOpenSection = vi.fn();
    const onPickSubscription = vi.fn();
    ask.mockResolvedValue({ ok: false, error: "x", blocked: "no_credits", account: { credits: 0, balance: 0, plan: "free", allowance: 100, periodEnd: null } });
    wrap({ initialTurns: [], onOpenSection, onPickSubscription });
    fireEvent.change(screen.getByTestId("assistant-input"), { target: { value: "Привет, помоги" } });
    fireEvent.submit(screen.getByTestId("assistant-start-form"));
    const card = await screen.findByTestId("oki-block");
    expect(card.textContent).toContain("Стартовые 100 кредитов закончились.");
    expect(card.textContent).toContain("2 500 кредитов");
    expect(card.textContent).not.toMatch(/15 в день|15 вопросов|тариф|—/i);
    expect(screen.getByTestId("oki-block-credits-details").textContent).toBe("Подписка не оплачена · Осталось 0 из 100");
    expect(screen.getByTestId("oki-block-pick").textContent).toBe("Оформить подписку");
    expect(screen.getByTestId("oki-block-mcp").textContent).toBe("Подключить MCP");
    fireEvent.click(screen.getByTestId("oki-block-pick"));
    expect(onPickSubscription).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId("oki-block-mcp"));
    expect(onOpenSection).toHaveBeenLastCalledWith("mcp");
  });
  it("история чата: не показывает списание кредитов под ответами, но оставляет строку консилиума", () => {
    wrap({
      initialTurns: [
        { id: "a", at: 1, user: "q1", answer: { kind: "text", text: "Ответ один", billing: { credits: 1, balance: 2499, plan: "paid", allowance: 2500 } } },
        { id: "b", at: 2, user: "q2", answer: { kind: "text", text: "Ответ консилиума. Консилиум: над ответом работали 3 из 4 участников.", billing: { credits: 13, balance: 2486, plan: "paid", allowance: 2500 } } },
        { id: "c", at: 3, user: "q3", answer: { kind: "text", text: "Ответ три", billing: { credits: 0, balance: 100, admin: true, plan: "admin", allowance: 100 } } },
        { id: "d", at: 4, user: "q4", answer: { kind: "text", text: "Ответ четыре", billing: { credits: 0, balance: 99, plan: "free", allowance: 100 } } },
      ],
    });
    for (const text of ["Ответ один", "Ответ консилиума.", "Ответ три", "Ответ четыре"]) {
      expect(document.body.textContent).toContain(text);
    }
    expect(document.body.textContent).toContain("Консилиум: над ответом работали 3 из 4 участников.");
    expect(screen.queryAllByTestId("oki-billing")).toHaveLength(0);
    expect(document.body.textContent).not.toMatch(/Списано|Осталось .*кредит|Ответ: бесплатно|Бесплатный ответ/);
  });

  it("новый ответ чата: не показывает списание и не меняет данные о списанных кредитах", async () => {
    const billing = { credits: 13, balance: 1652, plan: "paid", allowance: 2500 };
    ask.mockResolvedValue({
      ok: true,
      intent: "help",
      answer: { kind: "text", text: "Новый ответ консилиума. Консилиум: над ответом работали 3 из 4 участников.", billing },
    });
    wrap({ initialTurns: [] });
    fireEvent.change(screen.getByTestId("assistant-input"), { target: { value: "Напиши три идеи постов о том, как научиться готовить вкусный кофе дома" } });
    fireEvent.click(screen.getByTestId("assistant-send"));
    await waitFor(() => expect(screen.getByTestId("assistant-feed").textContent).toContain("Новый ответ консилиума"));
    expect(document.body.textContent).toContain("Консилиум: над ответом работали 3 из 4 участников.");
    expect(screen.queryAllByTestId("oki-billing")).toHaveLength(0);
    expect(document.body.textContent).not.toMatch(/Списано|Осталось .*кредит/);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(billing).toEqual({ credits: 13, balance: 1652, plan: "paid", allowance: 2500 });
  });

  it("английский чат: не показывает строку списания под ответом", () => {
    render(
      <LangProvider initialLang="en" initialSource="saved">
        <AssistantChat initialTurns={[
          { id: "en", at: 1, user: "q", answer: { kind: "text", text: "English reply", billing: { credits: 1, balance: 9, plan: "paid", allowance: 2500 } } },
        ]} />
      </LangProvider>,
    );
    expect(screen.getByText("English reply")).toBeTruthy();
    expect(screen.queryAllByTestId("oki-billing")).toHaveLength(0);
    expect(document.body.textContent).not.toMatch(/Spent 1 credit|credits left/);
  });
});
