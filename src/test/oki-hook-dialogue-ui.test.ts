import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("AssistantChat - диалог по реакциям на хуки без лишних элементов", () => {
  const chat = readFileSync(resolve(__dirname, "../components/cabinet/AssistantChat.tsx"), "utf8");

  it("реакция на хук остаётся на карточке и не отправляет сообщение вида «Зашло: ...»", () => {
    expect(chat).toContain("onHookReaction(turn.id, item, reaction)");
    expect(chat).not.toContain('send(lang === "en" ? `${label}: ${item.text}` : `${label}: ${item.text}`)');
    expect(chat).toContain('data-testid="oki-hook-reply"');
    expect(chat).toContain('data-testid="oki-hook-followup"');
    expect(chat).toContain('data-testid="oki-hook-next-actions"');
  });

  it("не выводит счётчик «осталось N из 5» и опрос обратной связи в чате", () => {
    expect(chat).not.toContain("oki-reply-remaining");
    expect(chat).not.toContain("remainingBackingsLabel");
    expect(chat).not.toContain("OkiFeedbackCard");
  });

  it("передаёт kind и cta ответа в chipsFor, чтобы прятать общие подсказки под хуками и ошибкой", () => {
    expect(chat).toContain("kind: turn.answer.kind");
    expect(chat).toContain('cta: turn.answer.kind === "text" ? turn.answer.cta : undefined');
  });
});
