import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const ask = vi.fn();
vi.mock("@/lib/cabinet-help.functions", () => ({ askCabinetHelp: (a: unknown) => ask(a) }));
const proactive = vi.fn(async () => null as unknown);
vi.mock("@/lib/chat-proactive.functions", () => ({ getChatProactiveState: () => proactive() }));
vi.mock("@/lib/onboarding-chat.functions", () => ({
  getChatHelpTurns: vi.fn(async () => ({ ok: true, helpTurns: [] })),
}));

import { AssistantChat } from "@/components/cabinet/AssistantChat";
import { LangProvider } from "@/lib/i18n";
import { ru } from "@/lib/cabinet-i18n/ru";

afterEach(() => {
  cleanup();
  ask.mockReset();
  window.localStorage.clear();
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

  it("тексты помощника: на «ты», короткое тире, «направление», без обещаний числа роликов", () => {
    const A = ru.assistantChat;
    const all = [A.greeting, A.placeholder, A.error, ...A.suggestions].join("\n");
    expect(all).not.toMatch(/[—–]|ниша|\bвы\b|\bвам\b|\bваш|\d+\s*ролик/i);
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

describe("«Чат» - закреплённый переход в «Цех» и живые подсказки (1.197)", () => {
  const facts = { direction: true, backings: 3, reels: 2, awaiting: 0, socials: 1, keywordBots: 1 };
  const manyTurns = Array.from({ length: 30 }, (_, i) => ({
    id: `t${i}`,
    at: 1000 + i,
    user: `Вопрос ${i}`,
    answer: { kind: "text" as const, text: `Ответ ${i}` },
  }));

  it("плашка «Цех» есть и в пустом чате, и с длинной перепиской, вне прокручиваемой ленты и вне поля ввода", () => {
    const onOpenSection = vi.fn();
    wrap({ initialTurns: manyTurns, onOpenSection });
    const link = screen.getByTestId("assistant-workshop-link");
    expect(screen.getByTestId("assistant-feed").contains(link)).toBe(false);
    expect(screen.getByTestId("assistant-composer").contains(link)).toBe(false);
    expect(link.textContent).toContain("Цех");
    fireEvent.click(link);
    expect(onOpenSection).toHaveBeenCalledWith("studio");
    cleanup();
    wrap({ initialTurns: [] });
    expect(screen.getByTestId("assistant-workshop-link")).toBeTruthy();
  });

  it("плашка не создаёт горизонтального overflow и не использует zoom: длинное - truncate", () => {
    const src = readFileSync("src/components/cabinet/AssistantChat.tsx", "utf8");
    const pill = src.slice(src.indexOf('data-testid="assistant-workshop"'), src.indexOf('data-testid="assistant-feed"'));
    expect(pill).toContain("shrink-0");
    expect(pill).toContain("min-w-0");
    expect(pill).toContain("truncate");
    expect(pill).not.toMatch(/fixed|absolute|zoom/);
  });

  it("статус плашки: ждут проверки, готовые, сборка из кабинета", async () => {
    wrap({ initialTurns: [], initialProactive: { userId: "w1", facts: { ...facts, awaiting: 3 } } });
    await waitFor(() => expect(screen.getByTestId("assistant-workshop-status").textContent).toBe("Ждут проверки: 3"));
    cleanup();
    wrap({ initialTurns: [], initialProactive: { userId: "w2", facts } });
    await waitFor(() => expect(screen.getByTestId("assistant-workshop-status").textContent).toBe("Готово роликов: 2"));
    cleanup();
    wrap({ initialTurns: [], initialProactive: { userId: "w3", facts }, workshopInWork: 4 });
    await waitFor(() => expect(screen.getByTestId("assistant-workshop-status").textContent).toBe("Идёт сборка: 4"));
  });

  it("пустой чат: стартовые вопросы подстраиваются под состояние", async () => {
    wrap({ initialTurns: [], initialProactive: { userId: "s1", facts: { ...facts, direction: false, backings: 0, reels: 0, socials: 0 } } });
    await waitFor(() => expect(screen.getByTestId("assistant-suggestions").textContent).toContain("Что такое ниша"));
    expect(screen.getByTestId("assistant-suggestions").textContent).toContain("Какие видео подойдут для подложек?");
  });

  it("после ответа помощника - 2-3 следующих шага, вопрос-чип уходит помощнику", async () => {
    ask.mockResolvedValue({ ok: true, intent: "help", answer: { kind: "text", text: "Ответ про ролики." } });
    const onOpenSection = vi.fn();
    wrap({ initialTurns: [], initialProactive: { userId: "f1", facts }, onOpenSection });
    await waitFor(() => expect(screen.getByTestId("assistant-workshop-status").textContent).toBe("Готово роликов: 2"));
    expect(screen.queryByTestId("assistant-followups")).toBeNull();
    fireEvent.change(screen.getByTestId("assistant-input"), { target: { value: "Привет" } });
    fireEvent.click(screen.getByTestId("assistant-send"));
    await screen.findByText("Ответ про ролики.");
    const box = await screen.findByTestId("assistant-followups");
    const chips = box.querySelectorAll("button");
    expect(chips.length).toBeGreaterThanOrEqual(2);
    expect(chips.length).toBeLessThanOrEqual(3);
    expect(chips[0]?.getAttribute("data-chip")).toBe("section:studio");
    const label = chips[1]?.textContent ?? "";
    ask.mockResolvedValue({ ok: true, intent: "help", answer: { kind: "text", text: "Второй ответ." } });
    fireEvent.click(chips[1] as HTMLElement);
    await screen.findByText("Второй ответ.");
    expect((ask.mock.calls[1]?.[0] as { data: { question: string } }).data.question).toBe(label);
    // Вопрос не повторяется среди новых чипов.
    const next = await screen.findByTestId("assistant-followups");
    expect(Array.from(next.querySelectorAll("button")).map((b) => b.textContent)).not.toContain(label);
  });

  it("человек написал - проактивная подсказка уступает место шагам после ответа", async () => {
    ask.mockResolvedValue({ ok: true, intent: "help", answer: { kind: "text", text: "Вот так." } });
    wrap({ initialTurns: [], initialProactive: { userId: "f3", facts: { ...facts, socials: 0 } } });
    await screen.findByTestId("assistant-proactive");
    fireEvent.change(screen.getByTestId("assistant-input"), { target: { value: "Привет" } });
    fireEvent.click(screen.getByTestId("assistant-send"));
    await screen.findByText("Вот так.");
    await screen.findByTestId("assistant-followups");
    expect(screen.queryByTestId("assistant-proactive")).toBeNull();
    // Подсказка не потрачена: вернётся при следующем открытии чата.
    const saved = JSON.parse(window.localStorage.getItem("xreels:chat-hints:f3") ?? "{}");
    expect(saved.dismissed ?? []).not.toContain("socials");
  });

  it("пока видна проактивная подсказка, чипов-продолжений нет (одна подсказка за раз)", async () => {
    wrap({
      initialTurns: [{ id: "a", at: 1, user: "Привет", answer: { kind: "text", text: "Здравствуй." } }],
      initialProactive: { userId: "f2", facts: { ...facts, socials: 0 } },
    });
    await screen.findByTestId("assistant-proactive");
    expect(screen.queryByTestId("assistant-followups")).toBeNull();
    fireEvent.click(screen.getByText("Не сейчас"));
    expect(await screen.findByTestId("assistant-followups")).toBeTruthy();
  });

  it("английский: плашка и подсказка на английском", async () => {
    const onReady = vi.fn();
    render(
      <LangProvider initialLang="en" initialSource="saved">
        <AssistantChat onReady={onReady} initialTurns={[]} initialProactive={{ userId: "e1", facts: { ...facts, socials: 0 } }} />
      </LangProvider>,
    );
    expect(screen.getByTestId("assistant-workshop-link").textContent).toContain("Workshop");
    const card = await screen.findByTestId("assistant-proactive");
    expect(card.textContent).toMatch(/Instagram|social/i);
  });

  it("кабинет передаёт в чат число роликов в сборке, а оболочка чата не тронута", () => {
    const cab = readFileSync("src/routes/_authenticated/cabinet.tsx", "utf8");
    expect(cab).toContain("workshopInWork={inWorkCount}");
    const css = readFileSync("src/styles.css", "utf8");
    expect(css).toContain("--onb-composer-h");
    expect(css).toContain('data-chatdoc');
  });
});
