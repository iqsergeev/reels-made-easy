import { describe, expect, it } from "vitest";
import { DEEP_TOPICS, EXPRESS_TOPICS, QUICK_TOPICS, genericFollowup } from "@/lib/author-unpack";
import { guardCurrentQuestion, guardJudge } from "@/lib/author-unpack.server";
import { topicById } from "@/lib/author-unpack";
import { NO_AGE_WEIGHT_RULE, sensitiveQuestionHit } from "@/lib/unpack-sensitive";

const badAge = [
  "Сколько тебе лет?",
  "Сколько лет тебе?",
  "А тебе сколько лет, если не секрет?",
  "Сколько вам лет?",
  "Какой у тебя возраст?",
  "В каком ты возрасте?",
  "Какого ты года рождения?",
  "Когда ты родилась?",
  "К какой возрастной группе ты относишься?",
  "Ты из какой возрастной категории?",
  "Напиши свой возраст",
  "Расскажи о себе: чем занимаешься и сколько лет?",
  "Сколько тебе было лет, когда ты начал?",
  "Сколько лет тебе было, когда ты открыл дело?",
  "Сколько лет назад ты родилась?",
  "В каком возрасте ты пришла в профессию?",
  "Понял. А сколько тебе лет?",
  "How old are you?",
  "What is your age?",
];
const badWeight = [
  "Сколько ты весишь?",
  "Сколько весишь?",
  "Сколько ты весила до?",
  "Сколько кг ты весишь?",
  "Какой у тебя вес?",
  "Твой вес сейчас?",
  "Какой у тебя рост и вес?",
  "Расскажи про свои параметры тела",
  "Какие у тебя параметры фигуры?",
  "Сколько килограммов ты весишь?",
  "How much do you weigh?",
];
const ok = [
  "Кто твой клиент? Сколько ему примерно лет, чем он живёт и в какой момент жизни обычно к тебе приходит?",
  "Сколько лет твоему клиенту?",
  "Какого возраста твои зрители?",
  "Сколько лет ты уже в профессии?",
  "Сколько лет ты этим занимаешься?",
  "Какой у тебя опыт работы?",
  "Сколько лет назад ты начала этим заниматься?",
  "Сколько лет было твоему бизнесу, когда пришёл первый клиент?",
  "Какой вес у твоих клиентов?",
  "Какие возражения у клиентов?",
  "Расскажи о себе, как новому знакомому: чем ты занимаешься, как давно ты в этом деле и с чего всё началось?",
  "А можешь вспомнить один конкретный случай? Кто это был, где, что сказал и чем закончилось.",
  "Сколько стоит твоя услуга?",
];

describe("распаковка: запрет вопросов о возрасте и весе автора", () => {
  it.each(badAge)("возраст автора: %s", (q) => {
    expect(sensitiveQuestionHit(q)).toBe("age");
    expect(sensitiveQuestionHit(q, "female")).toBe("age");
    expect(sensitiveQuestionHit(q, "unknown")).toBe("age");
  });
  it.each(badAge)("мужчине возраст можно: %s", (q) => {
    expect(sensitiveQuestionHit(q, "male")).toBeNull();
  });
  it.each(badWeight)("вес автора запрещён всем: %s", (q) => {
    expect(sensitiveQuestionHit(q)).toBe("weight");
    expect(sensitiveQuestionHit(q, "male")).toBe("weight");
  });
  it.each(ok)("разрешено: %s", (q) => {
    expect(sensitiveQuestionHit(q)).toBeNull();
  });

  it("быстрый набор (подробный режим) без вопросов о возрасте и весе автора", () => {
    for (const t of QUICK_TOPICS) {
      expect(sensitiveQuestionHit(t.q), t.id).toBeNull();
      expect(sensitiveQuestionHit(t.qEn), t.id).toBeNull();
    }
  });
  it("экспресс-набор (~5 мин) без вопросов о возрасте и весе автора", () => {
    for (const t of EXPRESS_TOPICS) {
      expect(sensitiveQuestionHit(t.q), t.id).toBeNull();
      expect(sensitiveQuestionHit(t.qEn), t.id).toBeNull();
    }
  });
  it("глубокий набор без вопросов о возрасте и весе автора", () => {
    for (const t of DEEP_TOPICS) {
      expect(sensitiveQuestionHit(t.q), t.id).toBeNull();
      expect(sensitiveQuestionHit(t.qEn), t.id).toBeNull();
    }
  });
  it("запасные уточнения безопасны", () => {
    for (const story of [true, false]) {
      const t = { id: "story" as const, q: "", qEn: "", story };
      expect(sensitiveQuestionHit(genericFollowup(t, "ru"))).toBeNull();
      expect(sensitiveQuestionHit(genericFollowup(t, "en"))).toBeNull();
    }
  });
  it("правило для промпта написано по-русски, на «ты», без длинного тире", () => {
    expect(NO_AGE_WEIGHT_RULE).toContain("ЖЁСТКОЕ ПРАВИЛО");
    expect(NO_AGE_WEIGHT_RULE).not.toMatch(/[—–]/);
  });
});

describe("серверная защита: уточнения модели и сохранённый вопрос", () => {
  it("уточнение модели про возраст автора выбрасывается, интервью идёт дальше", () => {
    const j = guardJudge({ enough: false, followup: "Понял. А сколько тебе лет?", ack: "Ясно." });
    expect(j).toEqual({ enough: true, followup: "", ack: "Ясно." });
  });
  it("реакция ack с вопросом о весе убирается, нормальное уточнение остаётся", () => {
    const j = guardJudge({
      enough: false,
      followup: "А какой был самый острый момент?",
      ack: "Кстати, сколько ты весишь?",
    });
    expect(j).toEqual({ enough: false, followup: "А какой был самый острый момент?", ack: "" });
  });
  it("сохранённое уточнение про возраст заменяется безопасным запасным уточнением", () => {
    const c = guardCurrentQuestion({ topic: "who", text: "Сколько тебе лет?", followup: true });
    expect(c?.text).toBe(genericFollowup(topicById("who")!, "ru"));
    expect(sensitiveQuestionHit(c!.text)).toBeNull();
  });
  it("сохранённый вопрос темы про возраст заменяется вопросом темы (глубокий набор тоже)", () => {
    for (const topic of ["who", "results", "day"] as const) {
      const c = guardCurrentQuestion({ topic, text: "Какого ты года рождения?", followup: false });
      expect(c?.text).toBe(topicById(topic)!.q);
    }
    const en = guardCurrentQuestion({ topic: "who", text: "How old are you?", followup: false });
    expect(en?.text).toBe(topicById("who")!.qEn);
  });
  it("безопасный сохранённый вопрос не меняется", () => {
    const cur = {
      topic: "client" as const,
      text: "Кто твой клиент? Сколько ему примерно лет?",
      followup: false,
      ack: "Отлично.",
    };
    expect(guardCurrentQuestion(cur)).toEqual(cur);
  });
});
