import { describe, expect, it } from "vitest";
import { voiceGuideRu, OKI_VOICE_HELP_MODEL } from "./cabinet-help.server";
import { appGuideRu, isGreeting, isCasualChat, isHelpIntent, isIdentityQuestion, isOffTopicStepMessage } from "./cabinet-help";
import { buildPublishedAnswer, buildScheduleAnswer, resolveDay } from "./cabinet-help.server";

describe("isHelpIntent", () => {
  it("treats questions as help", () => {
    expect(isHelpIntent("Какие ролики выйдут завтра?")).toBe(true);
    expect(isHelpIntent("Как перенести публикацию на другой день?")).toBe(true);
    expect(isHelpIntent("Сколько роликов в библиотеке")).toBe(true);
  });
  it("does not treat hook requests as help", () => {
    expect(isHelpIntent("хуки про утреннюю рутину")).toBe(false);
    expect(isHelpIntent("Создай видео про продажи")).toBe(false);
  });
});

describe("isCasualChat", () => {
  it("treats check-ins and small talk as not profile answers", () => {
    expect(isCasualChat("Тут?")).toBe(true);
    expect(isCasualChat("Да Здорово как дела")).toBe(true);
    expect(isCasualChat("привет")).toBe(true);
    expect(isCasualChat("как дела")).toBe(true);
    expect(isCasualChat("ау")).toBe(true);
  });
  it("keeps real onboarding answers", () => {
    expect(isCasualChat("Я детский психолог и веду семейный блог")).toBe(false);
    expect(isCasualChat("Новостройки и ипотека")).toBe(false);
    expect(isCasualChat("хуки про утреннюю рутину")).toBe(false);
  });
});

describe("schedule cards", () => {
  const item = (id: string) => ({
    id,
    time: "10:00",
    hook: "Заголовок",
    posterUrl: null,
    platform: "instagram" as const,
    handle: "demo",
    day: "2026-11-26",
  });

  it("summarizes tomorrow with up to 3 items", () => {
    const answer = buildScheduleAnswer([item("a"), item("b"), item("c"), item("d")], "завтра", "2026-11-26");
    expect(answer.kind).toBe("cards");
    if (answer.kind !== "cards") return;
    expect(answer.summary).toBe("Завтра выйдут 4 ролика.");
    expect(answer.items).toHaveLength(3);
    expect(answer.more).toBe(1);
    expect(answer.calendarDay).toBe("2026-11-26");
  });

  it("has an empty-day summary", () => {
    const answer = buildScheduleAnswer([], "завтра", "2026-11-26");
    expect(answer.kind).toBe("cards");
    if (answer.kind !== "cards") return;
    expect(answer.summary).toBe("Завтра публикаций нет.");
    expect(answer.items).toHaveLength(0);
    expect(answer.more).toBe(0);
  });

  it("summarizes recently published", () => {
    const answer = buildPublishedAnswer([item("a")]);
    expect(answer.kind).toBe("cards");
    if (answer.kind !== "cards") return;
    expect(answer.summary).toBe("Недавно вышли 1 ролик.");
  });

  it("resolves tomorrow from Moscow today", () => {
    const now = new Date("2026-11-25T12:00:00+03:00");
    const range = resolveDay("tomorrow", null, now);
    expect(range.from).toBe("2026-11-26");
    expect(range.label).toBe("завтра");
  });
});

describe("isOffTopicStepMessage", () => {
  it("treats identity and other questions as not a step answer", () => {
    for (const q of ["кто твой создатель", "Кто тебя создал", "что тут делать", "Тут?", "как дела"])
      expect(isOffTopicStepMessage(q), q).toBe(true);
  });
  it("lets a real direction through", () => {
    for (const q of ["Я риелтор в Казани", "Новостройки и ипотека", "веду блог про таро"])
      expect(isOffTopicStepMessage(q), q).toBe(false);
    expect(isIdentityQuestion("кто твой создатель")).toBe(true);
  });
});

describe("referral guide", () => {
  it("never promises withdrawals; balance pays only for your own subscription via the admin", () => {
    const g = appGuideRu();
    expect(g).toMatch(/Баланс нельзя вывести/);
    expect(g).toMatch(/оплатить только свою подписку/);
    expect(g).toMatch(/администратору/);
    expect(g).not.toMatch(/пока нет|появятся позже/);
  });
});

describe("subscription guide", () => {
  it("sends to the «Подписка» section, not the chat", () => {
    const g = appGuideRu();
    expect(g).toMatch(/- Подписка: отдельный раздел «Подписка» в меню/);
    expect(g).not.toMatch(/готовые ролики и подписка/);
  });
});

describe("chat section links in the guide", () => {
  it.skip("tells the assistant to link a section only when the question calls for it (устарело)", () => {
    const g = appGuideRu();
    expect(g).toMatch(/\[Название\]\(cabinet:id\)/);
    expect(g).toMatch(/Ссылку ставь только если это уместно по запросу/);
    expect(g).not.toMatch(/с других экранов в него ведёт поле/);
    expect(g).not.toMatch(/нижней панели разделов/);
  });

  it("does not send beginners to Production or require Memory before starting a Reel in chat", () => {
    const g = appGuideRu();
    const chat = g.split("\n").find((line) => line.startsWith("- Чат:"));
    expect(chat).toMatch(/прикрепить видео из галереи.*результат прямо в диалоге/);
    expect(chat).toMatch(/Подключать соцсеть для первого шага не надо/);
    expect(chat).toMatch(/не требуй сначала проходить базу знаний о тебе/i);
    expect(chat).not.toMatch(/Ролики здесь не собираются|предложи \[Производство\]/);
    expect(g).toMatch(/Для первого ролика предложи прикрепить видео прямо в чате/);
    expect(g).toMatch(/уточни, есть ли у человека свои видео с телефона/);
    expect(g).toMatch(/Не предлагай «собрать 5 хуков»/);
  });
});

describe("голосовой ответ OKI", () => {
  it("короткий промпт без длинного тире и без сторонних имён, короче полного гида", () => {
    const g = voiceGuideRu("подложек нет", "Загрузи подложку в Цехе");
    expect(g.length).toBeLessThan(appGuideRu().length / 2);
    expect(g).not.toMatch(/[—–]/);
    expect(g).not.toMatch(/zernio|elevenlabs|openai|whisper|lovable/i);
    expect(g).toMatch(/База знаний о тебе/);
    expect(OKI_VOICE_HELP_MODEL).toMatch(/mini/);
  });
});

describe("голосовой поток без длинного тире", () => {
  it("первая фраза и промежуточный текст проходят через sanitizeDashes", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("src/lib/cabinet-help.functions.ts", "utf8");
    expect(src).toContain('emit({ type: "sentence", text: sanitizeDashes(first) })');
    expect(src).toContain('emit({ type: "delta", text: sanitizeDashes(full) })');
  });
});

describe("isGreeting: светская реплика получает живой ответ, а не справку", () => {
  it("accepts «привет, как дела» and «как дела»", () => {
    for (const q of ["Привет", "Привет! Как дела?", "привет, как дела", "Как дела?", "Хай как ты", "hello how are you"])
      expect(isGreeting(q), q).toBe(true);
  });
  it("does not swallow real questions", () => {
    for (const q of ["Привет, как загрузить подложки?", "как дела с роликами в плане", "привет подскажи где подписка"])
      expect(isGreeting(q), q).toBe(false);
  });
});
