import { beforeEach, describe, expect, it, vi } from "vitest";

const provider = vi.hoisted(() => ({
  call: vi.fn(async () =>
    JSON.stringify({
      intent: "help",
      day: null,
      period: null,
      answer: "Три идеи Reels про керамику: вопрос мастеру, ошибка новичка и кадр до/после.",
    }),
  ),
}));
const ideaFacts = vi.hoisted(() => ({
  product: "",
  audience: "",
  about: "",
  portrait: "",
}));
const facts = vi.hoisted(() => ({
  load: vi.fn(async () => ({
    direction: true,
    free: true,
    backings: 2,
    reels: 3,
    socials: 1,
    autopilot: false,
    autopilotUnlocked: false,
    planned: 1,
    published: 2,
  })),
}));

vi.mock("./ai-model-call.server", () => ({
  callAiModelText: provider.call,
  stripJsonFence: (t: string) => t,
}));
vi.mock("@tanstack/react-start", () => {
  const b: any = new Proxy(function () {}, { get: () => () => b });
  return { createServerFn: () => b, createServerOnlyFn: (f: unknown) => f };
});
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("./keep-alive.server", () => ({ keepAlive: <T,>(p: T) => p }));
vi.mock("./onboarding-chat.functions", () => ({
  consumeOnboardingAiCall: vi.fn(async () => ({ ok: true })),
  saveHelpTurnFor: vi.fn(async () => {}),
}));
vi.mock("./publish-status.server", () => ({ loadPublications: vi.fn(async () => []) }));
vi.mock("./social-accounts.server", () => ({ loadSocialAccounts: vi.fn(async () => []) }));
vi.mock("./next-step.server", () => ({ loadAccountFacts: facts.load }));
vi.mock("./oki-sales.server", () => ({
  loadSalesContext: vi.fn(async () => null),
  salesStateLine: vi.fn(() => ""),
  answerPlanQuestion: vi.fn(async () => "x"),
}));
const actMock = vi.hoisted(() => ({
  lastAskAct: null as { action: "hooks" | "collect" | "publish" | "unpack" | "generic"; userText?: string; hasWorkshopReel?: boolean } | null,
  withoutAsking: false,
}));
vi.mock("./oki-act.server", () => ({
  loadLastAskAct: vi.fn(async () => actMock.lastAskAct),
  loadOkiActWithoutAsking: vi.fn(async () => actMock.withoutAsking),
}));
vi.mock("./oki-text-mode.server", () => ({ okiTextMode: () => "openai-smart" }));
vi.mock("./oki-gate.server", async () => {
  const real = await vi.importActual<typeof import("./oki-gate.server")>("./oki-gate.server");
  return {
    ...real,
    checkOkiAccess: (userId: string) =>
      real.checkOkiAccess(userId, {
        isPaid: async () => true,
        isAdmin: async () => false,
        isConfigured: () => true,
      }),
  };
});
vi.mock("./oki-reel-ideas.server", () => ({
  loadReelIdeaFacts: vi.fn(async () => ({ ...ideaFacts })),
}));
vi.mock("./oki-memory.server", () => ({
  memoryBlockWithin: vi.fn(async () => null),
  rememberFromMessage: vi.fn(async () => {}),
}));
vi.mock("./oki-billing.server", () => ({
  okiCreditsGate: vi.fn(async () => ({ ok: true, admin: true, account: null })),
  chargeAiUsage: vi.fn(async () => null),
  OKI_BILLABLE_CALL_KINDS: [],
}));

import { answerHelp, isBillableHelpResult } from "./cabinet-help.functions";
import { fallbackHelpText } from "./cabinet-help";
import { helpRetryAnswer, helpSubscriptionRequiredAnswer, isReelIdeasRequest, reelIdeasNeedTopicAnswer } from "./oki-reel-ideas";
import { OkiNotPaidError } from "./ai-client.server";
import { planLimitReason } from "./plan-limit";
import { okiBlockFromText } from "./oki-gate";
import { okiChatSuggestionChips } from "./oki-next-steps";
import { questionsBranchText } from "./oki-dec20-funnel";

const ctx = { section: "chat" } as never;
const GENERIC = "Скажи, что хочешь сделать";
const NEXT_TASK = "Следующее задание";

beforeEach(() => {
  provider.call.mockReset();
  provider.call.mockResolvedValue(
    JSON.stringify({
      intent: "help",
      day: null,
      period: null,
      answer: "Три идеи Reels про керамику: вопрос мастеру, ошибка новичка и кадр до/после.",
    }),
  );
  ideaFacts.product = "";
  ideaFacts.audience = "";
  ideaFacts.about = "";
  ideaFacts.portrait = "";
  facts.load.mockClear();
});

describe("запрос «Придумать Reels»", () => {
  it("узнаёт просьбу и без темы задаёт один вопрос, без общего меню", async () => {
    expect(isReelIdeasRequest("Придумать Reels")).toBe(true);
    const res = await answerHelp({ question: "Придумать Reels", context: ctx }, "u-ideas");
    expect(res.ok).toBe(true);
    if (!res.ok || res.answer.kind !== "text") throw new Error("expected text");
    expect(res.answer.text).toBe(reelIdeasNeedTopicAnswer("ru").text);
    expect(res.answer.text).toMatch(/что продаёшь или про какую тему/);
    expect(res.answer.text).not.toContain(GENERIC);
    expect(res.answer.text).not.toContain(NEXT_TASK);
    expect(provider.call).not.toHaveBeenCalled();
  });

  it("если продукт уже известен, модель даёт идеи, а не спрашивает снова что сделать", async () => {
    ideaFacts.product = "курс по керамике";
    ideaFacts.audience = "начинающие мастера";
    const res = await answerHelp({ question: "Придумать Reels", context: ctx }, "u-ideas");
    expect(res.ok).toBe(true);
    if (!res.ok || res.answer.kind !== "text") throw new Error("expected text");
    expect(provider.call).toHaveBeenCalled();
    expect(res.answer.text).toContain("Три идеи Reels про керамику");
    expect(res.answer.text).not.toContain(GENERIC);
    expect(res.answer.text).not.toMatch(/что хочешь сделать/i);
    expect(res.answer.text).not.toContain(NEXT_TASK);
    const firstCall = provider.call.mock.calls[0] as [{ instructions?: string }] | undefined;
    const instructions = String(firstCall?.[0]?.instructions ?? "");
    expect(instructions).toMatch(/курс по керамике/);
    expect(instructions).toMatch(/Не спрашивай, что он хочет сделать/);
  });
});

describe("обрыв связи с моделью", () => {
  it("повторяет временный сбой и отдаёт ответ модели", async () => {
    provider.call
      .mockRejectedValueOnce(new Error("socket hang up"))
      .mockResolvedValueOnce(
        JSON.stringify({ intent: "help", day: null, period: null, answer: "Подложки загружаются в Производстве." }),
      );
    const res = await answerHelp({ question: "Как загрузить подложки?", context: ctx }, "u-retry");
    expect(provider.call).toHaveBeenCalledTimes(2);
    expect(res.ok).toBe(true);
    if (!res.ok || res.answer.kind !== "text") throw new Error("expected text");
    expect(res.answer.text).toContain("Подложки загружаются в Производстве.");
    expect(res.answer.text).not.toContain(GENERIC);
    expect(res.answer.cta).toBeUndefined();
  });

  it("известный запрос и два обрыва: повтор без шаблона", async () => {
    ideaFacts.product = "курс по керамике";
    provider.call.mockRejectedValue(new Error("socket hang up"));
    const res = await answerHelp({ question: "Как загрузить подложки?", context: ctx }, "u-fail");
    expect(provider.call).toHaveBeenCalledTimes(2);
    expect(res.ok).toBe(true);
    if (!res.ok || res.answer.kind !== "text") throw new Error("expected text");
    expect(res.answer).toEqual(helpRetryAnswer("ru"));
    expect(res.answer.text).not.toContain(GENERIC);
    expect(res.answer.text).not.toContain("разобрать аккаунт");
    expect(res.answer.text).not.toContain(NEXT_TASK);
    expect(res.answer.cta).toBe("retry_help");
  });

  it("нет платной подписки (OkiNotPaidError): сообщение о подписке вместо «Сервер сейчас недоступен» и карточка PlanLimitCard", async () => {
    provider.call.mockRejectedValue(new OkiNotPaidError());
    const res = await answerHelp({ question: "Создать картинки", context: ctx }, "u-unpaid");
    expect(provider.call).toHaveBeenCalledTimes(1);
    expect(res.ok).toBe(true);
    if (!res.ok || res.answer.kind !== "text") throw new Error("expected text");
    expect(res.answer).toEqual(helpSubscriptionRequiredAnswer("ru"));
    expect(res.answer.text).not.toContain("Сервер сейчас недоступен");
    expect(res.answer.text).not.toMatch(/тариф|—/i);
    expect(res.answer.text).toContain("(cabinet:subscription)");
    expect(res.answer.cta).toBeUndefined();
    expect(planLimitReason(res.answer.text)).toBe("plan");
    expect(okiBlockFromText(res.answer.text)).toBeNull();
    expect(planLimitReason(helpSubscriptionRequiredAnswer("en").text)).toBe("plan");
    expect(okiBlockFromText(helpSubscriptionRequiredAnswer("en").text)).toBeNull();
  });
});

describe("следующее задание", () => {
  it("не дописывает чужое «Следующее задание» к ответу", async () => {
    provider.call.mockResolvedValue(
      JSON.stringify({ intent: "help", day: null, period: null, answer: "Подложки загружаются в Производстве." }),
    );
    const res = await answerHelp({ question: "Как загрузить подложки?", context: ctx }, "u-task");
    expect(res.ok).toBe(true);
    if (!res.ok || res.answer.kind !== "text") throw new Error("expected text");
    expect(res.answer.text).toBe("Подложки загружаются в Производстве.");
    expect(res.answer.text).not.toContain(NEXT_TASK);
    expect(res.answer.text).not.toContain("Статистику");
    expect(facts.load).toHaveBeenCalled();
  });
});

describe("выбор новичка", () => {
  it("несколько вопросов ведут к онбордингу, анализ без аккаунта - к подключению", async () => {
    const questions = await answerHelp({ question: "Несколько вопросов", context: ctx }, "u-funnel");
    expect(questions).toMatchObject({ ok: true, answer: { kind: "text", cta: "unpack", text: questionsBranchText("ru") } });
    const analysis = await answerHelp({ question: "Анализ аккаунта", context: ctx }, "u-funnel");
    expect(analysis).toMatchObject({ ok: true, answer: { kind: "text" } });
    if (!analysis.ok || analysis.answer.kind !== "text") throw new Error("expected text");
    expect(analysis.answer.cta).toBeUndefined();
    expect(analysis.answer.text).toContain("@ник");
    expect(analysis.answer.text).toMatch(/открытую страницу/);
    expect(analysis.answer.text).not.toMatch(/API-ключ|Зарегистрируйся|zernio|Скажи, что хочешь сделать/i);
  });
});

describe("кнопки под ответом", () => {
  it("после «Придумать Reels» не повторяет эту кнопку и не держит одно и то же меню", () => {
    const chips = okiChatSuggestionChips("ru", "Придумать Reels", {
      lastAnswer: "Сейчас придумаю идеи Reels. Напиши, что продаёшь или про какую тему снимать.",
      socials: 0,
      paid: false,
    });
    // Действие выбрано - ведём до конца, без общих чипов.
    expect(chips).toEqual([]);
  });

  it("запасной текст больше не предлагает общее меню", () => {
    expect(fallbackHelpText("Придумать Reels")).not.toContain(GENERIC);
    expect(fallbackHelpText("абракадабра")).not.toContain(GENERIC);
    expect(fallbackHelpText("абракадабра")).toMatch(/Сервер сейчас недоступен/);
  });
});

describe("описание к готовому ролику и «Сделай ты» в answerHelp", () => {
  it("«Напиши описание и призыв к действию для этого готового ролика» идёт в генерацию описания, а не в ask_act", async () => {
    actMock.lastAskAct = null;
    actMock.withoutAsking = false;
    provider.call.mockResolvedValue(
      JSON.stringify({
        intent: "help",
        day: null,
        period: null,
        answer: "Вот описание и CTA для твоего готового ролика: сохрани и напиши в комментариях слово «ПЛАН».",
      }),
    );
    const res = await answerHelp(
      { question: "Напиши описание и призыв к действию для этого готового ролика", context: ctx },
      "u-caption",
    );
    expect(provider.call).toHaveBeenCalledTimes(1);
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error("expected ok");
    expect(res.answer.kind).toBe("text");
    if (res.answer.kind !== "text") throw new Error("expected text");
    expect(res.answer.text).toContain("Вот описание и CTA");
    expect(res.answer.text).not.toContain("Хочешь сделать сам");
  });

  it("«Сделай ты» после запроса описания или при готовом ролике в чате НЕ отдаёт стартовую заглушку «Прикрепи через «+» видео...»", async () => {
    actMock.lastAskAct = {
      action: "collect",
      userText: "Напиши описание и призыв к действию для этого готового ролика",
      hasWorkshopReel: true,
    };
    actMock.withoutAsking = false;
    provider.call.mockResolvedValue(
      JSON.stringify({
        intent: "help",
        day: null,
        period: null,
        answer: "Готово: вот сильное описание к ролику и призыв к действию.",
      }),
    );
    const res = await answerHelp(
      {
        question: "Сделай ты",
        context: {
          section: "chat" as const,
          history: [
            { role: "user", text: "Напиши описание и призыв к действию для этого готового ролика" },
            { role: "assistant", text: "Хочешь сделать сам, или сделать мне?" },
          ],
        },
      },
      "u-do-it",
    );
    actMock.lastAskAct = null;
    expect(provider.call).toHaveBeenCalledTimes(1);
    expect(res.ok).toBe(true);
    if (!res.ok || res.answer.kind !== "text") throw new Error("expected text");
    expect(res.answer.text).toContain("Готово: вот сильное описание");
    expect(res.answer.text).not.toContain("Прикрепи через «+» видео");
  });

  it("клик по видеошаблону «Комикс» и последующее «Сделай ты» не триггерят онбординг ask_act и заглушку про видео в кадре", async () => {
    const { VIDEO_TEMPLATES } = await import("./prompt-templates");
    const { buildOkiTemplatePrompt } = await import("./oki-template-prompt");
    const comic = VIDEO_TEMPLATES.find((t) => t.id === "comic-book")!;
    const comicPrompt = buildOkiTemplatePrompt({ kind: "neural", template: comic }, "ru");

    actMock.lastAskAct = null;
    actMock.withoutAsking = false;
    provider.call.mockResolvedValueOnce(
      JSON.stringify({
        intent: "help",
        day: null,
        period: null,
        answer: "Беру шаблон «Комикс» (9:16). Прикрепи своё фото через «+» прямо здесь в чате - сделаем живую страницу комикса.",
      }),
    );

    const firstRes = await answerHelp({ question: comicPrompt, context: ctx }, "u-comic-template");
    expect(provider.call).toHaveBeenCalledTimes(1);
    const firstCallArg = (provider.call.mock.calls as unknown[][])[0]?.[0] as { instructions?: string } | string | undefined;
    const firstCallInstructions = typeof firstCallArg === "string" ? firstCallArg : String(firstCallArg?.instructions ?? "");
    expect(firstCallInstructions).toContain("КОНТЕКСТ ШАБЛОНА В ЧАТЕ");
    expect(firstRes.ok).toBe(true);
    if (!firstRes.ok || firstRes.answer.kind !== "text") throw new Error("expected text");
    expect(firstRes.answer.text).toContain("Комикс");
    expect(firstRes.answer.text).not.toContain("Хочешь сделать сам");

    // Даже если пользователь всё равно ответит «Сделай ты» при старом pendingAction="collect"
    actMock.lastAskAct = {
      action: "collect",
      userText: comicPrompt,
      hasWorkshopReel: false,
    };
    provider.call.mockResolvedValueOnce(
      JSON.stringify({
        intent: "help",
        day: null,
        period: null,
        answer: "Сделаю по шаблону «Комикс» прямо здесь - прикрепи фото через «+», чтобы я сохранил твоё лицо в кадре.",
      }),
    );

    const secondRes = await answerHelp(
      {
        question: "Сделай ты",
        context: {
          section: "chat" as const,
          history: [
            { role: "user", text: comicPrompt },
            { role: "assistant", text: "Хочешь сделать сам, или сделать мне?" },
          ],
        },
      },
      "u-comic-template",
    );
    actMock.lastAskAct = null;
    expect(provider.call).toHaveBeenCalledTimes(2);
    expect(secondRes.ok).toBe(true);
    if (!secondRes.ok || secondRes.answer.kind !== "text") throw new Error("expected text");
    expect(secondRes.answer.text).toContain("Комикс");
    expect(secondRes.answer.text).not.toContain("видео, где ты в кадре");
    expect(secondRes.answer.text).not.toContain("Договорились, веду я");
  });
});

describe("защита от списания кредитов при ошибке сервера", () => {
  it("helpRetryAnswer («Сервер сейчас недоступен») не считается платным ответом", () => {
    expect(isBillableHelpResult({ ok: true, intent: "help", answer: helpRetryAnswer("ru") })).toBe(false);
    expect(isBillableHelpResult({ ok: true, intent: "help", answer: helpRetryAnswer("en") })).toBe(false);
    expect(isBillableHelpResult({ ok: true, intent: "help", answer: helpSubscriptionRequiredAnswer("ru") })).toBe(false);
    expect(isBillableHelpResult({ ok: false, error: "err" })).toBe(false);
    expect(isBillableHelpResult({ ok: true, intent: "help", answer: { kind: "text", text: "Готовый план на 7 дней" } })).toBe(true);
  });

  it("«Собрать контент-план» без ниши сразу задаёт один короткий вопрос без вызова модели", async () => {
    const res = await answerHelp({ question: "Собрать контент-план", context: ctx }, "u-plan");
    expect(res.ok).toBe(true);
    if (!res.ok || res.answer.kind !== "text") throw new Error("expected text");
    expect(res.answer.text).toBe("Напиши в 1 строке, о чём блог и кого привлекаем - сразу соберу план на 7 дней прямо здесь.");
    expect(provider.call).not.toHaveBeenCalled();
  });
});
