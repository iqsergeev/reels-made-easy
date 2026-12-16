import { beforeEach, describe, expect, it, vi } from "vitest";
import { okiTextSmallTalk } from "@/lib/oki-text-small-talk";
import { fallbackHelpText } from "@/lib/cabinet-help";
import { answerHelp } from "@/lib/cabinet-help.functions";

const { gate, collect } = vi.hoisted(() => ({
  gate: vi.fn().mockResolvedValue("not_configured"),
  collect: vi.fn(),
}));
vi.mock("@/lib/oki-gate.server", () => ({ checkOkiAccess: gate }));
vi.mock("@/lib/ai-usage.server", () => ({ collectAiUsage: collect }));

const request = (question: string) =>
  answerHelp({ question, context: { section: "chat" } }, "synthetic");

describe("Локальный разговор в текстовом OKI", () => {
  beforeEach(() => {
    gate.mockClear();
    collect.mockClear();
  });

  it.each([
    "Привет! Как дела?",
    "привет, как у тебя дела",
    "  ПРИВЕТ — КАК ДЕЛА?!",
    "Да, здорово, как дела",
    "Здарова, как ты там?",
    "Прив! Чё как?",
    "Привет, как твои дела? 🙂",
    "как поживаешь?",
    "Здравствуйте! Как жизнь…",
  ])("касается только реплики: %s", async (question) => {
    expect(await request(question)).toEqual({
      ok: true,
      intent: "help",
      answer: {
        kind: "text",
        text:
          question === "как поживаешь?"
            ? "Всё хорошо, спасибо. Как у тебя?"
            : "Привет! Всё хорошо, спасибо. Как у тебя?",
      },
    });
    expect(gate).not.toHaveBeenCalled();
    expect(collect).not.toHaveBeenCalled();
  });

  it.each([
    ["Доброе утро", "Доброе утро! Я на связи."],
    ["Тут?", "Да, я здесь!"],
    ["Приветик", "Привет! Я на связи."],
    ["Спасибо!", "Пожалуйста!"],
    ["Hey, how are you?", "I’m doing well, thanks! How are you?"],
  ])("выбирает ответ по действительной цели: %s", (question, answer) => {
    expect(okiTextSmallTalk(question)).toBe(answer);
  });

  it("не перехватывает расписание, вложения, содержательные реплики и голос", async () => {
    for (const question of [
      "Привет! Как дела с публикацией завтра?",
      "Привет, когда выйдут ролики?",
      "Привет! Как дела?\nВложение: фото [image]: storage://chat-attachments/test",
      "Привет, я преподаватель английского",
      "Привет! Что делать в системе?",
    ])
      expect(okiTextSmallTalk(question)).toBeNull();
    const question = "Привет, когда выйдут ролики?";
    expect(fallbackHelpText(question)).toContain("Медиаплане");
    expect(await request(question)).toMatchObject({ ok: false, blocked: "not_configured" });
    expect(
      await answerHelp(
        { question: "Привет! Как дела?", context: { section: "chat" }, voice: true },
        "synthetic",
      ),
    ).toMatchObject({ ok: false, blocked: "not_configured" });
    expect(gate).toHaveBeenCalledTimes(2);
  });

  it("сохраняет первый шаг и выбор аккаунта", async () => {
    for (const question of [
      "Так, привет. Что делать в системе?",
      "Привет, с чего начать?",
      "Hi, how do I start?",
    ]) {
      expect(await request(question)).toMatchObject({ ok: true, answer: { cta: "unpack" } });
      expect(
        await answerHelp(
          {
            question,
            context: { section: "chat", chatAccount: { platform: "instagram", username: "test" } },
          },
          "synthetic",
        ),
      ).toMatchObject({ ok: true, answer: { cta: "analyze_account" } });
    }
    expect(gate).not.toHaveBeenCalled();
  });
});
