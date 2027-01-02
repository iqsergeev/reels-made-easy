import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("@/lib/oki-guide.functions", () => ({ okiGuideAct: vi.fn() }));

import { OkiStartGuide } from "@/components/cabinet/OkiStartGuide";
import { emptyStepsMap } from "@/lib/oki-guide";
import { LangProvider } from "@/lib/i18n";
import { helpAnswerMessage } from "@/lib/telegram/format";

afterEach(() => cleanup());
Object.defineProperty(Element.prototype, "scrollIntoView", {
  configurable: true,
  writable: true,
  value: vi.fn(),
});

it("гайд OKI не показывает списания под ответами и сохраняет цену перед запуском", () => {
  const old =
    "Запустил разбор аккаунта @test (списано 20 кр., остаток 80 кр.). Выводы появятся прямо здесь.";
  const view = {
    ok: true,
    available: true,
    steps: emptyStepsMap(),
    showButton: true,
    shouldAutoOpen: false,
    progress: { done: 0, skipped: 0, total: 6, percent: 0 },
    facts: null,
    session: {
      status: "active",
      currentStep: "memory",
      messages: [
        {
          id: "1",
          role: "assistant",
          text: "Ответ гайда",
          at: 1,
          creditsCharged: 1,
          balanceAfter: 81,
        },
        { id: "2", role: "assistant", text: old, at: 2 },
        { id: "3", role: "user", text: old, at: 3 },
        {
          id: "4",
          role: "assistant",
          text: "Запустить действие?",
          at: 4,
          widget: {
            type: "pending_action",
            action: {
              id: "act",
              title: "Собрать ролик",
              summary: "Описание",
              price: 10,
              balance: 80,
            },
          },
        },
      ],
      pendingAction: {
        id: "act",
        title: "Собрать ролик",
        summary: "Описание",
        price: 10,
        balance: 80,
      },
      autoOpened: false,
      turnsToday: 0,
      turnsDay: "2027-01-02",
      updatedAt: 1,
    },
  } as unknown as NonNullable<React.ComponentProps<typeof OkiStartGuide>["initialView"]>;

  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <OkiStartGuide initialView={view} onClose={() => {}} />
    </LangProvider>,
  );
  expect(screen.getByText("Ответ гайда").parentElement?.textContent).toBe("Ответ гайда");
  expect(
    screen.getByText("Запустил разбор аккаунта @test. Выводы появятся прямо здесь."),
  ).toBeTruthy();
  expect(screen.getByText(old)).toBeTruthy(); // Текст пользователя не меняем.
  expect(document.body.textContent).not.toContain("-1 кр.");
  expect(document.body.textContent).not.toContain("остаток 81");
  expect(screen.getByTestId("guide-confirm-action").textContent).toBe("Да, запускай (10 кр.)");
  expect(view.session.messages[0]!.creditsCharged).toBe(1);
  expect(view.session.messages[1]!.text).toBe(old);
});

it("Telegram передаёт ответ OKI и строку консилиума без списания кредитов", () => {
  const text = "Готовый ответ. Консилиум: над ответом работали 3 из 4 участников.";
  const message = helpAnswerMessage({
    kind: "text",
    text,
    billing: { credits: 13, balance: 1652, plan: "paid", allowance: 2500 },
  });
  expect(message.text).toBe(text);
});
