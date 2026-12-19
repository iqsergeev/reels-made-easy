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
    expect(genericFollowup(goal, "ru")).toMatch(/продаж|личного бренда|для себя/);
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

describe("распаковка: первый вопрос про цель блога и ветка без продаж", () => {
  it("и быстрый, и подробный режим начинаются с цели блога", () => {
    expect(firstQuickQuestion("ru")).toMatch(/Для чего ты ведёшь блог/);
    expect(firstExpressQuestion("ru")).toBe(firstQuickQuestion("ru"));
    expect(QUICK_TOPICS[0]!.id).toBe("goal");
    expect(EXPRESS_TOPICS[0]!.id).toBe("goal");
    expect(firstQuickQuestion("ru")).not.toMatch(/—/);
  });

  it("чипы и формулировки целей различают продажи, бренд и «для себя»", () => {
    expect(classifyBlogGoal("Продажи")).toBe("commercial");
    expect(classifyBlogGoal("Личный бренд")).toBe("personal");
    expect(classifyBlogGoal("Для себя")).toBe("personal");
    expect(classifyBlogGoal("Веду блог, чтобы продавать консультации")).toBe("commercial");
    expect(classifyBlogGoal("Выкладываю для себя и близких")).toBe("personal");
    expect(classifyBlogGoal("Не хочу ничего продавать")).toBe("personal");
  });

  it("при цели «для себя» пропускает вопрос про продажи и говорит про зрителя", () => {
    const afterWho = {
      goal: { status: "done" as const, followups: 0 },
      who: { status: "done" as const, followups: 0 },
    };
    expect(nextTopic("quick", afterWho, [], undefined, "commercial")?.id).toBe("offer");
    expect(nextTopic("quick", afterWho, [], undefined, "personal")?.id).toBe("client");
    expect(topicQuestion(topicById("client")!, "ru", false, "personal")).toMatch(/смотрит/);
    expect(topicQuestion(topicById("client")!, "ru", false, "personal")).not.toMatch(/клиент/);
    expect(nextTopic("quick", afterWho, [EXPRESS_MARK], undefined, "personal")?.id).toBe("client");
    expect(
      nextTopic(
        "quick",
        { ...afterWho, client: { status: "done", followups: 0 } },
        [EXPRESS_MARK],
        undefined,
        "personal",
      )?.id,
    ).toBe("pain");
  });

  it("в глубокой распаковке без продаж нет цены, страхов перед покупкой и первой продажи", () => {
    const personal = nextDeepBatch({}, 20, "personal");
    expect(personal).not.toContain("fears");
    expect(personal).not.toContain("price");
    expect(personal).not.toContain("first_client");
    expect(nextDeepBatch({}, 20, "commercial")).toEqual(DEEP_TOPICS.map((t) => t.id));
    expect(topicQuestion(topicById("dream")!, "ru", false, "personal")).toMatch(/зритель/);
  });
});
