import { describe, expect, it } from "vitest";
import {
  heuristicReplyCheck,
  decideTurnAction,
  clarifyReply,
  parseCurrent,
  unpackTaskReply,
} from "@/lib/author-unpack";

describe("база знаний о тебе: реплика не по вопросу (1.355)", () => {
  it.each([
    "Что делаем?",
    "чё делаем",
    "Че делаем?",
    "чо делаем",
    "Что мы делаем?",
    "что делаем дальше",
    "зачем это?",
    "А это зачем?",
    "не понял",
    "Не понимаю",
    "что писать?",
    "?",
    "what are we doing?",
  ])("«%s» - не ответ", (s) => {
    expect(heuristicReplyCheck(s)).toBe("not_answer");
  });

  it.each([
    "Не могу похудеть после родов",
    "Я нутрициолог, 7 лет помогаю женщинам наладить питание",
    "Клиенты пишут: «почему я не могу похудеть?»",
    "Они спрашивают - как быстро будет результат?",
    "Почему я не худею после родов?",
    "Зачем мне это, если я уже всё пробовала - так говорит клиент",
  ])("«%s» - ответ", (s) => {
    expect(heuristicReplyCheck(s)).toBe("answer");
  });

  it("спорный вопрос уходит на проверку моделью", () => {
    expect(heuristicReplyCheck("а ты кто?")).toBe("unsure");
  });

  it("объяснение - строго про текущий вопрос, короткое тире", () => {
    const r = unpackTaskReply({ topic: "pain", n: 4, total: 7 });
    expect(r).toBe(
      "Собираем твою базу знаний о тебе: вопрос 4 из 7 - про то, с чем к тебе приходят клиенты. Ответь своими словами, и идём дальше.",
    );
    expect(r).not.toMatch(/[\u2012-\u2015]/);
    expect(unpackTaskReply({ topic: "who", n: 1, total: 6, lang: "en" })).toContain("question 1 of 6");
  });

  it("реплика-вопрос хранится в текущем вопросе, но не в ответах", () => {
    const c = parseCurrent({ topic: "pain", text: "С какой проблемой?", followup: false, ack: "Собираем", aside: "чё делаем" });
    expect(c?.aside).toBe("чё делаем");
    expect(parseCurrent({ topic: "pain", text: "x" })?.aside).toBeUndefined();
  });
});

describe("база знаний о тебе: решение по ходу OKI - все intent (1.355)", () => {
  const t = (intent: string, is_answer: boolean) => ({ intent, is_answer });

  it("answer - сохраняем", () => {
    expect(decideTurnAction("Не могу похудеть после родов", "answer", t("answer", true))).toBe("save");
  });
  it("answer_plus_question - сохраняем отвечающую часть", () => {
    expect(
      decideTurnAction("Мамы после родов. А зачем тебе это?", "answer", t("answer_plus_question", true)),
    ).toBe("save");
  });
  it("question - не сохраняем, объясняем и повторяем", () => {
    expect(decideTurnAction("а ты кто такой?", "unsure", t("question", false))).toBe("clarify");
  });
  it("offtopic - не сохраняем", () => {
    expect(decideTurnAction("расскажи анекдот", "answer", t("offtopic", false))).toBe("clarify");
  });
  it("smalltalk - не сохраняем", () => {
    expect(decideTurnAction("как дела?", "unsure", t("smalltalk", false))).toBe("clarify");
  });
  it("skip - пропускаем", () => {
    expect(decideTurnAction("давай дальше без этого", "answer", t("skip", false))).toBe("skip");
    expect(decideTurnAction("Пропустить", "answer", null)).toBe("skip");
  });
  it("быстрая проверка сильнее модели для «чё делаем»", () => {
    expect(decideTurnAction("чё делаем", "not_answer", t("answer", true))).toBe("clarify");
    expect(decideTurnAction("Что делаем?", "not_answer", null)).toBe("clarify");
  });
  it("модель не ответила: unsure/answer считаем ответом", () => {
    expect(decideTurnAction("а ты кто?", "unsure", null)).toBe("save");
    expect(decideTurnAction("Не могу похудеть после родов", "answer", null)).toBe("save");
  });
  it("текст OKI на «чё делаем» - строгий, про текущий вопрос", () => {
    const r = clarifyReply({
      reply: "чё делаем",
      modelReply: "Клиенты приходят с лишним весом, давай разберём их боли.",
      topic: "pain",
      n: 4,
      total: 7,
    });
    expect(r).toBe(
      "Собираем твою базу знаний о тебе: вопрос 4 из 7 - про то, с чем к тебе приходят клиенты. Ответь своими словами, и идём дальше.",
    );
  });
  it("для других вопросов к OKI берём живой ответ модели, без него - текст кода", () => {
    expect(
      clarifyReply({ reply: "а ты кто?", modelReply: "Я OKI, помогаю собрать твою базу знаний о тебе.", topic: "who", n: 1, total: 7 }),
    ).toBe("Я OKI, помогаю собрать твою базу знаний о тебе.");
    expect(clarifyReply({ reply: "а ты кто?", topic: "who", n: 1, total: 7 })).toContain("вопрос 1 из 7");
  });
});
