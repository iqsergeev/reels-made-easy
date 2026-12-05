import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const ask = vi.fn();
vi.mock("@/lib/cabinet-help.functions", () => ({ askCabinetHelp: (a: unknown) => ask(a) }));
vi.mock("@/lib/onboarding-chat.functions", () => ({
  getChatHelpTurns: vi.fn(async () => ({ ok: true, helpTurns: [] })),
}));

import { AssistantChat } from "@/components/cabinet/AssistantChat";
import { LangProvider } from "@/lib/i18n";
import { ru } from "@/lib/cabinet-i18n/ru";

afterEach(() => {
  cleanup();
  ask.mockReset();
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
