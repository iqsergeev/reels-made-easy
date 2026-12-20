import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const yappingScript = [
  "3 варианта первой фразы:",
  "1. Половина советов в моей нише звучит умно, но на деле только сливает время.",
  "2. Если ты всё ещё делаешь «как принято», не удивляйся, почему результата нет.",
  "3. Сейчас скажу вещь, за которую в нашей нише обычно спорят в комментариях.",
  "",
  "Текст для телесуфлёра (60 секунд, дерзко и с иронией):",
  "Все любят повторять одну и ту же красивую схему... звучит солидно, да? Только в жизни она почти не работает.",
  "Пока все спорят, как сделать «идеально»... ты теряешь месяц и ноль охватов.",
  "Посмотри на тех, у кого реально идёт рост... они режут лишнее и делают проще.",
  "В следующем ролике разберу вторую часть этой схемы на живом примере... жми подписку, чтобы не пропустить продолжение.",
].join("\n");

const provider = vi.hoisted(() => ({
  call: vi.fn(async (_args?: { instructions?: string; input?: string }) =>
    JSON.stringify({
      intent: "help",
      day: null,
      period: null,
      answer: yappingScript,
    }),
  ),
}));

const planAnswer = vi.hoisted(() => vi.fn(async () => "Бесплатно - 5 подложек из своих видео с хуками."));

vi.mock("@/lib/ai-model-call.server", () => ({
  callAiModelText: provider.call,
  stripJsonFence: (t: string) => t,
}));
vi.mock("@tanstack/react-start", () => {
  const b: any = new Proxy(function () {}, { get: () => () => b });
  return { createServerFn: () => b, createServerOnlyFn: (f: unknown) => f };
});
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/keep-alive.server", () => ({ keepAlive: <T,>(p: T) => p }));
vi.mock("@/lib/onboarding-chat.functions", () => ({
  consumeOnboardingAiCall: vi.fn(async () => ({ ok: true })),
  saveHelpTurnFor: vi.fn(async () => {}),
  getChatHelpTurns: vi.fn(async () => ({ ok: true, helpTurns: [] })),
}));
vi.mock("@/lib/publish-status.server", () => ({ loadPublications: vi.fn(async () => []) }));
vi.mock("@/lib/social-accounts.server", () => ({ loadSocialAccounts: vi.fn(async () => []) }));
vi.mock("@/lib/next-step.server", () => ({
  loadAccountFacts: vi.fn(async () => ({
    direction: true,
    free: true,
    backings: 0,
    reels: 0,
    socials: 0,
    autopilot: false,
    autopilotUnlocked: false,
    planned: 0,
    published: 0,
  })),
}));
vi.mock("@/lib/oki-sales.server", () => ({
  loadSalesContext: vi.fn(async () => null),
  salesStateLine: vi.fn(() => ""),
  answerPlanQuestion: planAnswer,
}));
vi.mock("@/lib/oki-act.server", () => ({
  loadLastAskAct: vi.fn(async () => null),
  loadOkiActWithoutAsking: vi.fn(async () => true),
}));
vi.mock("@/lib/oki-text-mode.server", () => ({ okiTextMode: () => "openai-smart" }));
vi.mock("@/lib/oki-gate.server", async () => {
  const real = await vi.importActual<typeof import("@/lib/oki-gate.server")>("@/lib/oki-gate.server");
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
vi.mock("@/lib/oki-reel-ideas.server", () => ({
  loadReelIdeaFacts: vi.fn(async () => ({ product: "", audience: "", about: "", portrait: "" })),
}));
vi.mock("@/lib/oki-memory.server", () => ({
  memoryBlockWithin: vi.fn(async () => null),
  rememberFromMessage: vi.fn(async () => {}),
}));
vi.mock("@/lib/oki-billing.server", () => ({
  OKI_BILLABLE_CALL_KINDS: [],
  okiCreditsGate: vi.fn(async () => ({ ok: true, admin: true, account: null })),
  chargeAiUsage: vi.fn(async () => null),
}));
vi.mock("@/lib/chat-proactive.functions", () => ({ getChatProactiveState: vi.fn(async () => null) }));
vi.mock("@/lib/oki-voice.functions", () => ({ getOkiVoiceStatus: vi.fn(async () => ({ available: false })), transcribeOkiSpeech: vi.fn() }));
vi.mock("@/lib/account-analysis.functions", () => ({
  requestChatAccountAnalysis: vi.fn(),
  saveChatAccountAnalysisTurn: vi.fn(async () => ({ ok: true })),
}));

import {
  OKI_SCENARIO_CARDS,
  formatScenarioAnswersBrief,
  isScenarioAnswersBrief,
  parseScenarioBriefCard,
} from "@/lib/oki-scenario-cards";
import { isPlanQuestion } from "@/lib/oki-sales";
import { okiChatSuggestionChips } from "@/lib/oki-next-steps";
import { answerHelp } from "@/lib/cabinet-help.functions";

const YAPPING_BRIEF = [
  "Сценарий: Яппинг",
  "- Какую тему разбираем в яппинге? Спорная мысль по моей нише",
  "- Какая длительность ролика? 60 секунд (глубокий разбор)",
  "- Какая подача тебе ближе? Дерзко и с иронией",
  "- Чем закрываем ролик? Подписка на продолжение",
].join("\n");

beforeEach(() => {
  provider.call.mockClear();
  planAnswer.mockClear();
});

afterEach(() => {
  cleanup();
});

describe("Сценарий «Яппинг» и защита всех 12 сценариев от подмены ответом про подписку", () => {
  it("бриф Яппинга с «Подписка на продолжение» не перехватывается как вопрос о подписке и вызывает генерацию сценария", async () => {
    expect(isScenarioAnswersBrief(YAPPING_BRIEF)).toBe(true);
    expect(parseScenarioBriefCard(YAPPING_BRIEF)?.id).toBe("yapping");
    expect(isPlanQuestion(YAPPING_BRIEF)).toBe(false);

    const res = await answerHelp(
      { question: YAPPING_BRIEF, context: { section: "chat", lang: "ru" } },
      "u-yapping-1",
    );

    expect(res.ok).toBe(true);
    expect(planAnswer).not.toHaveBeenCalled();
    expect(provider.call).toHaveBeenCalledTimes(1);
    const callArgs = provider.call.mock.calls[0]?.[0] ?? {};
    expect(callArgs.input).toBe(YAPPING_BRIEF);
    expect(callArgs.instructions).toContain("телесуфлёра");
    expect(callArgs.instructions).toContain("Не рассказывай про подписку xReels");
    expect(callArgs.instructions).toContain("не отправляй пользователя в другие разделы");

    if (res.ok && res.answer.kind === "text") {
      expect(res.answer.text).toContain("3 варианта первой фразы");
      expect(res.answer.text).toContain("телесуфлёра");
      expect(res.answer.text).not.toContain("1 690");
      expect(res.answer.text).not.toContain("5 подложек");
    }
  });

  it("под результатом сценария Яппинга не показываются общие кнопки (Сделать ещё вариант, Сделать карусель, Подключить аккаунт)", () => {
    const chips = okiChatSuggestionChips("ru", YAPPING_BRIEF, {
      lastAnswer: yappingScript,
      answerKind: "text",
      socials: 0,
      hasInstagram: false,
      paid: false,
      hasKnowledge: true,
    });
    expect(chips).toEqual([]);
  });

  it("все 12 сценариев со всеми вариантами ответов и пользовательским словом «подписка» не попадают в isPlanQuestion и не показывают общие чипы", () => {
    expect(OKI_SCENARIO_CARDS).toHaveLength(12);
    for (const card of OKI_SCENARIO_CARDS) {
      const base: Record<string, string> = {};
      for (const s of card.steps) base[s.id] = s.options[0]?.label ?? "";

      const briefs = [
        formatScenarioAnswersBrief(card, base),
        formatScenarioAnswersBrief(card, base, "Финал - подписка на профиль и цена в описании"),
      ];
      for (const s of card.steps) {
        for (const opt of s.options) {
          briefs.push(formatScenarioAnswersBrief(card, { ...base, [s.id]: opt.label }));
        }
      }

      for (const brief of briefs) {
        expect(parseScenarioBriefCard(brief)?.id, card.id).toBe(card.id);
        expect(isPlanQuestion(brief), `${card.id}: ${brief}`).toBe(false);
        expect(
          okiChatSuggestionChips("ru", brief, {
            lastAnswer: "Готовый результат ролика и нейросети.",
            answerKind: "text",
            socials: 0,
            paid: false,
          }),
          card.id,
        ).toEqual([]);
      }
    }
  });

  it("проблемные сценарии (Видео с подложкой, Монтаж из твоих видео, Контент-студия, Разбор аккаунта) идут в модель, а не в перехватчики", async () => {
    const cases = [
      formatScenarioAnswersBrief(OKI_SCENARIO_CARDS.find((c) => c.id === "backing-video")!, {
        topic: "Боль аудитории",
        backing: "Сделать с несколькими подложками",
        layers: "Хук + субтитры + музыка",
        cta: "Подписка на профиль",
      }),
      formatScenarioAnswersBrief(OKI_SCENARIO_CARDS.find((c) => c.id === "montage-footage")!, {
        goal: "Рост охватов",
        style: "Динамичный монтаж",
        sound: "Музыка в ритм",
        cta: "Да, подписка",
      }),
      formatScenarioAnswersBrief(OKI_SCENARIO_CARDS.find((c) => c.id === "content-studio")!, {
        deliverable: "Серия из 3 роликов",
        topic: "Запуск продукта",
        tone: "Экспертный",
        cta: "Комментарий",
      }),
      formatScenarioAnswersBrief(OKI_SCENARIO_CARDS.find((c) => c.id === "account-audit")!, {
        source: "Ссылка на профиль",
        goal: "Больше заявок",
        depth: "Глубокий разбор",
      }),
    ];

    for (const brief of cases) {
      provider.call.mockClear();
      planAnswer.mockClear();
      const res = await answerHelp({ question: brief, context: { section: "chat", lang: "ru" } }, "u-scen-all");
      expect(res.ok).toBe(true);
      expect(planAnswer).not.toHaveBeenCalled();
      expect(provider.call).toHaveBeenCalledTimes(1);
    }
  });

  it("реальные вопросы пользователя о подписке xReels по-прежнему распознаются isPlanQuestion", () => {
    expect(isPlanQuestion("Сколько стоит подписка?")).toBe(true);
    expect(isPlanQuestion("Что входит в платную версию?")).toBe(true);
    expect(isPlanQuestion("Подписка на продолжение")).toBe(false);
    expect(isPlanQuestion("Подписка на профиль")).toBe(false);
  });
});
