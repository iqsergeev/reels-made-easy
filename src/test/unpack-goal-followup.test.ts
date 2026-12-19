import { describe, expect, it } from "vitest";
import {
  DEEP_TOPICS,
  EXPRESS_MARK,
  EXPRESS_TOPICS,
  QUICK_TOPICS,
  classifyBlogGoal,
  firstExpressQuestion,
  firstQuickQuestion,
  followupFitsTopic,
  genericFollowup,
  looksVague,
  nextDeepBatch,
  nextTopic,
  pickFollowup,
  fallbackAboutAnswer,
  goalFromAnswers,
  LEGACY_UNPACK_QUESTIONS,
  presentCurrentQuestion,
  parseTopics,
  topicById,
  topicQuestion,
} from "@/lib/author-unpack";

const who = topicById("who")!;
const offer = topicById("offer")!;
const goal = topicById("goal")!;

describe("распаковка: лишнее уточнение не уходит от текущего вопроса", () => {
  it("короткий отказ «ничего не продаю» раньше считался общим ответом", () => {
    expect("Не хочу ничего продавать".length).toBeLessThan(25);
    expect(looksVague("Не хочу ничего продавать")).toBe(true);
  });

  it("после «чем занимаешься» не спрашивает «кто это был»", () => {
    const followup = pickFollowup({
      topic: who,
      answer: "Я тестировщик, проверяю приложения",
      lang: "ru",
      allowFollowup: true,
      turn: {
        enough: false,
        followup: "Расскажи, кто это был, подробнее",
      },
    });
    expect(followup).toBe("");
  });

  it("после «не хочу ничего продавать» не повторяет тот же чужой вопрос", () => {
    const followup = pickFollowup({
      topic: offer,
      answer: "Не хочу ничего продавать",
      lang: "ru",
      allowFollowup: true,
      turn: {
        enough: false,
        followup: "Расскажи, кто это был, подробнее",
      },
    });
    expect(followup).toBe("");
  });

  it("если модель молчит, запасное уточнение тоже не про «кто это был»", () => {
    expect(genericFollowup(who, "ru")).not.toMatch(/кто это был/i);
    expect(genericFollowup(offer, "ru")).not.toMatch(/кто это был/i);
    expect(genericFollowup(goal, "ru")).toMatch(/целевое действие|после просмотра/);
    const fallback = pickFollowup({
      topic: topicById("pain")!,
      answer: "по-разному",
      lang: "ru",
      allowFollowup: true,
      turn: null,
    });
    expect(fallback).not.toMatch(/кто это был/i);
    expect(fallback).toMatch(/проблем|клиент/);
  });

  it("на общий ответ «кто ты» запасной вопрос остаётся про занятие", () => {
    const followup = pickFollowup({
      topic: who,
      answer: "работаю",
      lang: "ru",
      allowFollowup: true,
      turn: { enough: false, followup: "Расскажи, кто это был, подробнее" },
    });
    expect(followup).not.toMatch(/кто это был/i);
    expect(followup).toMatch(/занимаешься|роликах/);
  });

  it("чужое уточнение модели отбрасывается, если оно не про текущую тему", () => {
    expect(followupFitsTopic(who, "Расскажи, кто это был, подробнее")).toBe(false);
    expect(followupFitsTopic(offer, "Кто это был, где, что сказал и чем закончилось?")).toBe(false);
    expect(followupFitsTopic(topicById("story")!, "Кто это был и чем закончилось?")).toBe(true);
  });
});

const FIRST_THREE_RU = [
  "Зачем тебе рилс и другой контент? Что зритель должен сделать после просмотра, какое целевое действие?",
  "Какую проблему зрителя или клиента ты решаешь?",
  "Что ты продаешь и кому? Опиши портрет целевой аудитории покупателя или зрителя (если не продаешь): пол, возраст, интересы и другие критерии",
] as const;

describe("распаковка: первые три вопроса и ветка без продаж", () => {
  it("и быстрый, и подробный режим начинаются с цели роликов, проблемы и оффера", () => {
    expect(firstQuickQuestion("ru")).toBe(FIRST_THREE_RU[0]);
    expect(firstExpressQuestion("ru")).toBe(firstQuickQuestion("ru"));
    expect(QUICK_TOPICS.slice(0, 3).map((t) => t.q)).toEqual([...FIRST_THREE_RU]);
    expect(EXPRESS_TOPICS.slice(0, 3).map((t) => t.q)).toEqual([...FIRST_THREE_RU]);
    expect(QUICK_TOPICS.slice(0, 3).map((t) => t.id)).toEqual(["goal", "pain", "offer"]);
    expect(EXPRESS_TOPICS.slice(0, 3).map((t) => t.id)).toEqual(["goal", "pain", "offer"]);
    expect(firstQuickQuestion("ru")).not.toMatch(/—/);
    expect(FIRST_THREE_RU.join(" ")).not.toMatch(/—/);
  });

  it("чипы и формулировки целей различают продажи, бренд и «для себя»", () => {
    expect(classifyBlogGoal("Продажи")).toBe("commercial");
    expect(classifyBlogGoal("Личный бренд")).toBe("personal");
    expect(classifyBlogGoal("Для себя")).toBe("personal");
    expect(classifyBlogGoal("Веду блог, чтобы продавать консультации")).toBe("commercial");
    expect(classifyBlogGoal("Выкладываю для себя и близких")).toBe("personal");
    expect(classifyBlogGoal("Не хочу ничего продавать")).toBe("personal");
  });

  it("третий вопрос про продажу и аудиторию задаём всем, включая цель «для себя»", () => {
    const afterPain = {
      goal: { status: "done" as const, followups: 0 },
      pain: { status: "done" as const, followups: 0 },
    };
    expect(nextTopic("quick", afterPain, [], undefined, "commercial")?.id).toBe("offer");
    expect(nextTopic("quick", afterPain, [], undefined, "personal")?.id).toBe("offer");
    expect(topicQuestion(topicById("offer")!, "ru", false, "personal")).toBe(FIRST_THREE_RU[2]);
    expect(topicQuestion(topicById("offer")!, "ru", true, "personal")).toBe(FIRST_THREE_RU[2]);
    expect(nextTopic("quick", afterPain, [EXPRESS_MARK], undefined, "personal")?.id).toBe("offer");
    expect(
      nextTopic(
        "quick",
        { ...afterPain, offer: { status: "done", followups: 0 } },
        [EXPRESS_MARK],
        undefined,
        "personal",
      )?.id,
    ).toBe("who");
  });

  it("возвращает прежние вопросы про клиента и стиль, без незапрошенных замен", () => {
    expect(topicQuestion(topicById("client")!, "ru", false, "unknown")).toBe(
      "Кто твой клиент? Сколько ему примерно лет, чем он живёт и в какой момент жизни обычно к тебе приходит?",
    );
    expect(topicQuestion(topicById("client")!, "ru", false, "personal")).toBe(
      "Кто смотрит твои ролики? Сколько им примерно лет, чем они живут и в какой момент обычно открывают твоё видео?",
    );
    expect(topicQuestion(topicById("client")!, "ru", true, "unknown")).toBe(
      "Для кого твои ролики? Кто твой клиент или зритель?",
    );
    expect(topicQuestion(topicById("client")!, "ru", true, "personal")).toBe("Для кого твои ролики? Кто твой зритель?");
    expect(EXPRESS_TOPICS.at(-1)?.q).toBe(
      "Какой стиль и тон тебе ближе в роликах - по-дружески, строго, с юмором, дерзко?",
    );
    expect(EXPRESS_TOPICS.map((t) => t.q).join("\n")).not.toMatch(/В какой момент человек обычно открывает/);
    expect(EXPRESS_TOPICS.map((t) => t.id)).not.toContain("now_after");
    expect(QUICK_TOPICS.map((t) => t.q).join("\n")).not.toMatch(/В какой момент зритель или клиент обычно открывает/);
    expect(QUICK_TOPICS[3]!.id).toBe("who");
    expect(QUICK_TOPICS.map((t) => t.q).filter((q) => /что ты прода/i.test(q))).toHaveLength(1);
    expect(EXPRESS_TOPICS.map((t) => t.q).filter((q) => /что ты прода/i.test(q))).toHaveLength(1);
  });

  it("старый ответ «Кто твой клиент» остаётся на теме client", () => {
    const parsed = parseTopics({ client: { status: "done", followups: 0 } });
    expect(parsed.client?.status).toBe("done");
    expect(
      nextTopic(
        "quick",
        {
          goal: { status: "done", followups: 0 },
          pain: { status: "done", followups: 0 },
          offer: { status: "done", followups: 0 },
          who: { status: "done", followups: 0 },
          client: { status: "done", followups: 0 },
        },
        [],
      )?.id,
    ).toBe("now_after");
  });

  it("дополнительная распаковка начинается с тем, общения и запретов, без упора только на продажи", () => {
    expect(DEEP_TOPICS.slice(0, 7).map((t) => t.id)).toEqual([
      "themes",
      "voice",
      "taboo",
      "why_you",
      "results",
      "fears",
      "faq",
    ]);
    expect(DEEP_TOPICS[0]!.q).toBe("Какие темы ты хочешь освещать?");
    expect(DEEP_TOPICS[1]!.q).toBe("Как обычно общаешься со зрителем и клиентом?");
    expect(DEEP_TOPICS[2]!.q).toBe("Чего в роликах быть не должно?");
    expect(topicQuestion(topicById("why_you")!, "ru", false, "personal")).not.toMatch(/продаж|покупк|клиенты в итоге/);
    expect(topicQuestion(topicById("results")!, "ru", false, "unknown")).toMatch(/охваты|пока нет/);
    expect(topicQuestion(topicById("fears")!, "ru", false, "personal")).toMatch(/зрител/);
    expect(topicQuestion(topicById("fears")!, "ru", false, "personal")).not.toMatch(/прежде чем купить/);
    const personal = nextDeepBatch({}, 20, "personal");
    expect(personal[0]).toBe("themes");
    expect(personal).toContain("fears");
    expect(personal).not.toContain("price");
    expect(personal).not.toContain("first_client");
    expect(nextDeepBatch({}, 20, "commercial")).toEqual(DEEP_TOPICS.map((t) => t.id));
    expect(topicQuestion(topicById("dream")!, "ru", false, "personal")).toMatch(/зритель/);
  });

  it("уже данный ответ про общение не переезжает на новый первый вопрос блока", () => {
    const done = { voice: { status: "done" as const, followups: 0 } };
    expect(nextTopic("deep", done, ["themes", "voice", "taboo", "why_you", "results"])?.id).toBe("themes");
    expect(nextDeepBatch(done, 5)[0]).toBe("themes");
    expect(nextDeepBatch(done, 5)).not.toContain("voice");
  });

  it("старый ответ остаётся на своей теме, а запасной профиль берёт «кто ты», не первый ответ", () => {
    const answers = [
      { topic: "goal", answer: "Чтобы зритель написал в директ" },
      { topic: "pain", answer: "Не понимает, с чего начать" },
      { topic: "who", answer: "Я фитнес-тренер" },
    ];
    expect(goalFromAnswers(answers)).toBe("unknown");
    expect(fallbackAboutAnswer(answers)).toEqual({ index: 2, text: "Я фитнес-тренер" });
    expect(
      presentCurrentQuestion(
        {
          topic: "goal",
          text: LEGACY_UNPACK_QUESTIONS[0],
          followup: false,
        },
        "ru",
        false,
      ).text,
    ).toBe(FIRST_THREE_RU[0]);
    expect(goalFromAnswers([...answers, { topic: "offer", answer: "Не хочу ничего продавать" }])).toBe(
      "personal",
    );
  });
});
