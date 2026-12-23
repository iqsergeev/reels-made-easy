import { beforeEach, describe, expect, it, vi } from "vitest";

// Модель не вызывается: callAiModelText подменён и сам пишет расход, как настоящая обёртка ИИ.
const provider = vi.hoisted(() => ({
  usage: { promptTokens: 3500, completionTokens: 200 },
  answer: "Загрузи подложки в Производстве.",
  calls: 0,
}));
vi.mock("./ai-model-call.server", async () => {
  const usage = await vi.importActual<typeof import("./ai-usage.server")>("./ai-usage.server");
  return {
    callAiModelText: vi.fn(async (p: { kind?: string }) => {
      provider.calls += 1;
      usage.recordAiUsage({ kind: p.kind ?? "chat", model: "grok-4.20-0309-non-reasoning", ...provider.usage, ok: true });
      return JSON.stringify({ intent: "help", day: null, period: null, answer: provider.answer });
    }),
    stripJsonFence: (t: string) => t,
  };
});
vi.mock("@tanstack/react-start", () => {
  const b: any = new Proxy(function () {}, { get: () => () => b });
  return { createServerFn: () => b, createServerOnlyFn: (f: unknown) => f };
});
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("./keep-alive.server", () => ({ keepAlive: <T,>(p: T) => p }));
const quota = vi.hoisted(() => ({ consume: vi.fn(async (): Promise<{ ok: boolean; error?: string }> => ({ ok: true })) }));
vi.mock("./onboarding-chat.functions", () => ({
  consumeOnboardingAiCall: quota.consume,
  saveHelpTurnFor: vi.fn(async () => {}),
}));
vi.mock("./publish-status.server", () => ({ loadPublications: vi.fn(async () => []) }));
vi.mock("./social-accounts.server", () => ({ loadSocialAccounts: vi.fn(async () => []) }));
vi.mock("./next-step.server", () => ({ loadAccountFacts: vi.fn(async () => null) }));
vi.mock("./oki-memory.server", () => ({
  memoryBlockWithin: vi.fn(async () => null),
  rememberFromMessage: vi.fn(async () => {}),
}));
vi.mock("./oki-sales.server", () => ({
  loadSalesContext: vi.fn(async () => null),
  salesStateLine: vi.fn(() => ""),
  answerPlanQuestion: vi.fn(async () => "x"),
}));
vi.mock("./oki-act.server", () => ({
  loadLastAskAct: vi.fn(async () => null),
  loadOkiActWithoutAsking: vi.fn(async () => false),
}));
// Провайдер уже подменён выше. Имитируем настроенный маршрут без настоящего ключа.
vi.mock("./oki-text-mode.server", () => ({ okiTextMode: () => "grok" }));
vi.mock("./oki-gate.server", async () => {
  const real = await vi.importActual<typeof import("./oki-gate.server")>("./oki-gate.server");
  return {
    ...real,
    checkOkiAccess: (userId: string) =>
      real.checkOkiAccess(userId, { isPaid: async () => true, isAdmin: async () => false, isConfigured: () => true }),
  };
});

import { AI_MODEL_PRICES_USD, creditsForCost, priceForModel, usageCost, usdRubRate, DEFAULT_USD_RUB_RATE } from "./ai-pricing";
import { collectAiUsage } from "./ai-usage.server";
import { __setXaiTestDeps, xaiChatText } from "./ai-client.server";
import { __setBillingTestDeps, chargeAiUsage, okiCreditsGate, priceUsage, type UsageLedgerRow } from "./oki-billing.server";
import { answerHelp } from "./cabinet-help.functions";
import { okiBlockFromText, okiBlockText } from "./oki-gate";
import { okiBillingLine, okiNoCreditsDetails, planLabel } from "./credits";

const PERIOD_END = "2027-01-15T09:00:00.000Z";
import { parseHelpTurns } from "./chat-help-turns";
import { appGuideRu } from "./cabinet-help";
import { MCP_HOOKS_NO_CREDITS_TEXT, MCP_HOOKS_NO_SUBSCRIPTION_TEXT, mcpHooksAccess, handleMcpRequest, __setMcpHooksAccessDeps } from "./mcp.server";

const bank = vi.hoisted(() => ({ balance: 10, admin: false, plan: "paid" as "paid" | "free", allowance: 2500, debits: [] as Array<{ amount: number; reason: string }>, rows: [] as UsageLedgerRow[] }));

beforeEach(() => {
  provider.calls = 0;
  provider.usage = { promptTokens: 3500, completionTokens: 200 };
  quota.consume.mockClear();
  bank.balance = 10;
  bank.admin = false;
  bank.plan = "paid";
  bank.allowance = 2500;
  bank.debits = [];
  bank.rows = [];
  __setBillingTestDeps({
    isAdmin: async () => bank.admin,
    account: async () => ({ balance: bank.balance, allowance: bank.allowance, periodEnd: PERIOD_END, plan: bank.plan }),
    debit: async (_u, amount, reason) => {
      if (bank.balance < amount) return { ok: false, reason: "insufficient" };
      bank.balance -= amount;
      bank.debits.push({ amount, reason });
      return { ok: true, balance: bank.balance };
    },
    insertLedger: async (rows) => {
      bank.rows.push(...rows);
    },
    rate: () => 100,
  });
});

const ctx = { section: "chat" } as never;

describe("цены и расчёт кредитов", () => {
  it("цена модели чата - из документации провайдера, неизвестная модель считается по самой дорогой", () => {
    expect(AI_MODEL_PRICES_USD["grok-4.20-0309-non-reasoning"]).toEqual({ inputPerM: 1.25, outputPerM: 2.5 });
    expect(priceForModel("grok-4.20-non-reasoning").known).toBe(true);
    const unknown = priceForModel("какая-то-модель");
    expect(unknown.known).toBe(false);
    expect(unknown.price).toEqual(AI_MODEL_PRICES_USD["grok-4.7"]);
  });
  it("себестоимость: токены × цена × курс", () => {
    const c = usageCost({ model: "grok-4.20-0309-non-reasoning", promptTokens: 4000, completionTokens: 400 }, 100);
    expect(c.costUsd).toBeCloseTo((4000 * 1.25 + 400 * 2.5) / 1e6, 10);
    expect(c.costRub).toBeCloseTo(0.6, 10);
  });
  it("кредиты = max(1, ceil(себестоимость × 2)), дробь не копим", () => {
    expect(creditsForCost(0)).toBe(1);
    expect(creditsForCost(0.2)).toBe(1);
    expect(creditsForCost(0.5)).toBe(1);
    expect(creditsForCost(0.51)).toBe(2);
    expect(creditsForCost(1.6)).toBe(4);
    expect(creditsForCost(Number.NaN)).toBe(1);
  });
  it("курс - из AI_USD_RUB_RATE, иначе по умолчанию", () => {
    expect(usdRubRate({ AI_USD_RUB_RATE: "92,5" })).toBe(92.5);
    expect(usdRubRate({ AI_USD_RUB_RATE: "abc" })).toBe(DEFAULT_USD_RUB_RATE);
    expect(usdRubRate({})).toBe(DEFAULT_USD_RUB_RATE);
  });
  it("обычный ответ после сокращения промпта стоит 1 кредит", () => {
    const p = priceUsage({ calls: [{ kind: "chat-help", model: "grok-4.20-0309-non-reasoning", promptTokens: 3500, completionTokens: 250, ok: true }], billableKinds: ["chat-help"], rate: 100 });
    expect(p.billable).toBe(true);
    expect(p.credits).toBe(1);
  });
  it("приветствие и память не платные", () => {
    const p = priceUsage({ calls: [{ kind: "chat-greeting", model: "grok-4.20-0309-non-reasoning", promptTokens: 900, completionTokens: 40, ok: true }], billableKinds: ["chat-help"], rate: 100 });
    expect(p.billable).toBe(false);
    expect(p.credits).toBe(0);
  });
});

describe("сбор расхода из ответа модели", () => {
  it("токены из ответа провайдера (как в логе [oki-ai]) попадают в сбор запроса", async () => {
    const prev = process.env["OKI_XAI_API_KEY"];
    process.env["OKI_XAI_API_KEY"] = "test-key";
    __setXaiTestDeps({
      transport: async () => ({ status: 200, json: { choices: [{ message: { content: "ok" } }], usage: { prompt_tokens: 1234, completion_tokens: 56 } } }),
      paidCheck: async () => true,
    });
    try {
      const { result, calls } = await collectAiUsage(() => xaiChatText({ userId: "u1", kind: "chat-help", messages: [{ role: "user", content: "привет" }] }));
      expect(result).toBe("ok");
      expect(calls).toEqual([{ kind: "chat-help", model: "grok-4.20-0309-non-reasoning", promptTokens: 1234, completionTokens: 56, ok: true }]);
    } finally {
      __setXaiTestDeps({ transport: null, paidCheck: null });
      if (prev === undefined) delete process.env["OKI_XAI_API_KEY"];
      else process.env["OKI_XAI_API_KEY"] = prev;
    }
  });
});

describe("проверка кредитов до модели и списание после", () => {
  it("подсказка с чего начать не расходует кредиты или дневной лимит", async () => {
    bank.balance = 0;
    await expect(answerHelp({ question: "Привет, что делать в системе?", context: ctx }, "u1", "start"))
      .resolves.toMatchObject({ ok: true, intent: "help", answer: { kind: "text", text: expect.stringContaining("Что выберешь?") } });
    expect(provider.calls).toBe(0);
    expect(quota.consume).not.toHaveBeenCalled();
    expect(bank.debits).toEqual([]);
    expect(bank.rows).toEqual([]);
  });

  it("0 кредитов - отказ, и у админа тоже", async () => {
    bank.balance = 0;
    expect(await okiCreditsGate("u1")).toMatchObject({ ok: false, reason: "no_credits", balance: 0, info: { credits: 0, balance: 0, plan: "paid", allowance: 2500, periodEnd: PERIOD_END } });
    bank.admin = true;
    expect(await okiCreditsGate("u1")).toMatchObject({ ok: false, reason: "no_credits" });
  });

  it("чат при 0 кредитов: модель не зовём, дневной счётчик не трогаем, карточка «Кредиты закончились»", async () => {
    bank.balance = 0;
    const res = await answerHelp({ question: "как загрузить подложки?", context: ctx }, "u1", "t1");
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.blocked).toBe("no_credits");
    expect(res.error).toBe(okiBlockText("no_credits"));
    expect(okiBlockFromText(res.error)).toBe("no_credits");
    expect(res.error).not.toMatch(/[—–]|тариф/i);
    expect(provider.calls).toBe(0);
    expect(quota.consume).not.toHaveBeenCalled();
    expect(bank.debits).toEqual([]);
  });

  it("ответ с моделью: списан 1 кредит, строка журнала, цена и остаток в ответе (без дневного лимита 15/день)", async () => {
    quota.consume.mockResolvedValue({ ok: false, error: "daily limit" });
    const res = await answerHelp({ question: "как загрузить подложки?", context: ctx }, "u1", "turn-1");
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(provider.calls).toBe(1);
    expect(quota.consume).not.toHaveBeenCalled();
    expect(bank.debits).toEqual([{ amount: 1, reason: "oki_chat" }]);
    expect(res.answer.billing).toEqual({ credits: 1, balance: 9, plan: "paid", allowance: 2500, periodEnd: PERIOD_END });
    expect(bank.rows).toHaveLength(1);
    expect(bank.rows[0]).toMatchObject({
      user_id: "u1",
      turn_id: "turn-1",
      kind: "oki_chat",
      call_kind: "chat-help",
      model: "grok-4.20-0309-non-reasoning",
      prompt_tokens: 3500,
      completion_tokens: 200,
      markup: 2,
      usd_rub_rate: 100,
      credits_charged: 1,
      balance_after: 9,
    });
    expect(bank.rows[0]!.cost_rub).toBeCloseTo(0.4875, 6);
  });

  it("дорогой ответ стоит больше 1 кредита (округление вверх)", async () => {
    provider.usage = { promptTokens: 20000, completionTokens: 1000 };
    const res = await answerHelp({ question: "расскажи подробно про медиаплан?", context: ctx }, "u1");
    // (20000×1.25 + 1000×2.5)/1e6 × 100 × 2 = 5.5 ₽ -> 6 кредитов
    expect(res.ok && res.answer.billing).toMatchObject({ credits: 6, balance: 4 });
  });

  it("админ: кредиты списываются наравне со всеми", async () => {
    bank.admin = true;
    const res = await answerHelp({ question: "как загрузить подложки?", context: ctx }, "u1");
    expect(res.ok).toBe(true);
    expect(bank.debits).toEqual([{ amount: 1, reason: "oki_chat" }]);
    expect(res.ok && res.answer.billing).toEqual({ credits: 1, balance: 9, plan: "paid", allowance: 2500, periodEnd: PERIOD_END });
    expect(bank.rows[0]).toMatchObject({ credits_charged: 1, balance_after: 9 });
  });

  it("ответ без модели (приветствие без ИИ, вопрос о создателе) - бесплатно", async () => {
    const res = await answerHelp({ question: "кто тебя создал?", context: ctx }, "u1");
    expect(res.ok && res.answer.billing).toBeFalsy();
    expect(bank.debits).toEqual([]);
    expect(bank.rows).toEqual([]);
  });

  it("вспомогательный вызов без платного - только журнал с 0", async () => {
    const info = await chargeAiUsage({
      userId: "u1",
      admin: false,
      billableKinds: ["chat-help"],
      calls: [{ kind: "chat-greeting", model: "grok-4.20-0309-non-reasoning", promptTokens: 800, completionTokens: 30, ok: true }],
    });
    expect(info).toBeNull();
    expect(bank.debits).toEqual([]);
    expect(bank.rows[0]).toMatchObject({ kind: "oki_greeting", credits_charged: 0, note: "free" });
  });

  it("чат OKI не ограничен 15 вопросами в день и работает пока есть кредиты", async () => {
    bank.balance = 100;
    quota.consume.mockResolvedValue({ ok: false, error: "daily limit" });
    const res = await answerHelp({ question: "как загрузить подложки?", context: ctx }, "u1", "turn-16");
    expect(res.ok).toBe(true);
    expect(quota.consume).not.toHaveBeenCalled();
  });
});

describe("строка цены под ответом", () => {
  it("на «ты», только короткое тире, без названий сервисов", () => {
    expect(okiBillingLine({ credits: 1, balance: 2499, plan: "paid", allowance: 2500 })).toBe("Списано 1 кредит · Подписка xReels · Осталось 2 499 из 2 500 кредитов");
    expect(okiBillingLine({ credits: 3, balance: 12, plan: "paid", allowance: 2500 })).toBe("Списано 3 кредита · Подписка xReels · Осталось 12 из 2 500 кредитов");
    expect(okiBillingLine({ credits: 1, balance: 99, plan: "free", allowance: 100 })).toBe("Списано 1 кредит · Демо-доступ · Осталось 99 из 100 кредитов");
    expect(okiBillingLine({ credits: 5, balance: null })).toBe("Списано 5 кредитов");
    expect(okiBillingLine({ credits: 1, balance: 9 })).toBe("Списано 1 кредит · Осталось 9 кредитов");
    expect(okiBillingLine({ credits: 0, balance: 100, admin: true, plan: "admin", allowance: 100 })).toBe("Ответ: бесплатно · Админ · Осталось 100 из 100");
    expect(okiBillingLine({ credits: 1, balance: 9, plan: "paid", allowance: 2500 }, "en")).toBe("Spent 1 credit · xReels subscription · 9 of 2 500 credits left");
    expect(okiBillingLine({ credits: 0, balance: 5, plan: "free", allowance: 100 })).toBe("Бесплатный ответ · Демо-доступ · Осталось 5 из 100 кредитов");
    expect(okiBillingLine({ credits: 1, balance: 39, plan: "free", allowance: 100 })).toBe("Списано 1 кредит · Демо-доступ · Осталось 39 из 100 кредитов");
    expect(okiBillingLine({ credits: 0, balance: 5, plan: "free", allowance: 100 }, "en")).toBe("Free reply · Demo access · 5 of 100 credits left");
    expect(okiBillingLine({ credits: 0, balance: 5, plan: "free", allowance: 100 })).not.toMatch(/^0 кредитов|Ответ: 0|Подписка не оплачена/);
    for (const b of [{ credits: 1, balance: 2499, plan: "paid" as const, allowance: 2500 }, { credits: 0, balance: 0, plan: "free" as const, allowance: 100 }]) {
      expect(okiBillingLine(b)).not.toMatch(/[—–]|тариф/i);
    }
  });
  it("цена сохраняется в истории чата и переживает перезагрузку", () => {
    const [t] = parseHelpTurns([{ id: "a", at: 1, user: "q", answer: { kind: "text", text: "ok", billing: { credits: 1, balance: 9 } } }]);
    expect(t!.answer).toEqual({ kind: "text", text: "ok", billing: { credits: 1, balance: 9 } });
    const [bad] = parseHelpTurns([{ id: "b", at: 1, user: "q", answer: { kind: "text", text: "ok", billing: { credits: -1 } } }]);
    expect(bad!.answer).toEqual({ kind: "text", text: "ok" });
  });
});

describe("подписка в чате", () => {
  it("название подписки: есть, не оплачена, админ", () => {
    expect(planLabel("paid")).toBe("Подписка xReels");
    expect(planLabel("free")).toBe("Подписка не оплачена");
    expect(planLabel("admin")).toBe("Админ");
    expect(planLabel(undefined)).toBeNull();
  });
  it("карточка «Кредиты закончились»: подписка, 0 из N и дата нового пакета по Москве", () => {
    expect(okiNoCreditsDetails({ credits: 0, balance: 0, plan: "paid", allowance: 2500, periodEnd: PERIOD_END })).toEqual([
      "Подписка xReels · Осталось 0 из 2 500",
      "Новый пакет придёт 15.01",
    ]);
    expect(okiNoCreditsDetails({ credits: 0, balance: 0, plan: "free", allowance: 100, periodEnd: null })).toEqual(["Подписка не оплачена · Осталось 0 из 100"]);
    expect(okiNoCreditsDetails(undefined)).toEqual([]);
  });
  it("сервер отдаёт подписку и пакет вместе с отказом, без подписки - «не оплачена» и пакет 100", async () => {
    bank.balance = 0;
    bank.plan = "free";
    bank.allowance = 100;
    const res = await answerHelp({ question: "как загрузить подложки?", context: ctx }, "u1", "t9");
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.blocked).toBe("no_credits");
    expect(res.account).toEqual({ credits: 0, balance: 0, plan: "free", allowance: 100, periodEnd: PERIOD_END });
    expect(okiNoCreditsDetails(res.account)[0]).toBe("Подписка не оплачена · Осталось 0 из 100");
  });
  it("подписка и пакет переживают перезагрузку истории", () => {
    const billing = { credits: 1, balance: 9, plan: "paid", allowance: 2500, periodEnd: PERIOD_END };
    const [t] = parseHelpTurns([{ id: "a", at: 1, user: "q", answer: { kind: "text", text: "ok", billing } }]);
    expect(t!.answer).toEqual({ kind: "text", text: "ok", billing });
    const [bad] = parseHelpTurns([{ id: "b", at: 1, user: "q", answer: { kind: "text", text: "ok", billing: { credits: 1, balance: 9, plan: "vip", periodEnd: "не дата" } } }]);
    expect(bad!.answer).toEqual({ kind: "text", text: "ok", billing: { credits: 1, balance: 9 } });
  });
});

describe("сокращённый системный промпт OKI", () => {
  const OLD_LENGTH = 13618;
  it("минимум вдвое короче прежнего", () => {
    expect(appGuideRu().length).toBeLessThanOrEqual(OLD_LENGTH / 2);
  });
  it("ключевые правила на месте", () => {
    const g = appGuideRu();
    for (const s of ["на «ты»", "короткое тире", "«Цех»", "«тарифы»", "«продюсер»", "Никогда не называй OpenAI", "[Название](cabinet:id)"]) expect(g).toContain(s);
    for (const s of ["Контент-завод", "Мой контент", "Медиаплан", "Разбор аккаунта", "Модули", "Подписка", "База знаний о тебе", "Кредиты"]) expect(g).toContain(s);
    expect(g).not.toMatch(/[—–]/);
    expect(g).not.toMatch(/zernio|elevenlabs|heygen|lovable/i);
  });
});

describe("MCP generate_hooks: подписка и кредиты", () => {
  it("без подписки и без кредитов - отказ; админу подписка не нужна, но кредиты проверяются", async () => {
    const deps = (paid: boolean, credits: boolean, admin = false) => ({
      isAdmin: async () => admin,
      isPaid: async () => paid,
      credits: async () => ({ ok: credits }),
    });
    expect(await mcpHooksAccess("u1", deps(false, true))).toEqual({ ok: false, text: MCP_HOOKS_NO_SUBSCRIPTION_TEXT });
    expect(await mcpHooksAccess("u1", deps(true, false))).toEqual({ ok: false, text: MCP_HOOKS_NO_CREDITS_TEXT });
    expect(await mcpHooksAccess("u1", deps(true, true))).toEqual({ ok: true, admin: false });
    expect(await mcpHooksAccess("u1", deps(false, true, true))).toEqual({ ok: true, admin: true });
    expect(await mcpHooksAccess("u1", deps(false, false, true))).toEqual({ ok: false, text: MCP_HOOKS_NO_CREDITS_TEXT });
    expect(MCP_HOOKS_NO_CREDITS_TEXT).not.toMatch(/[—–]/);
  });

  it("инструмент без подписки отвечает ошибкой и модель не зовёт", async () => {
    __setMcpHooksAccessDeps({ isAdmin: async () => false, isPaid: async () => false, credits: async () => ({ ok: true }) });
    try {
      const req = new Request("https://xreels.fun/mcp", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: "Bearer xr_test" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "generate_hooks", arguments: { count: 3 } } }),
      });
      const res = await handleMcpRequest(req, {
        auth: async () => ({ ok: true as const, userId: "u1", actionsEnabled: true }),
        scope: async (userId: string) => ({ supabase: {} as never, userId }),
      });
      const body = (await res.json()) as { result: { isError: boolean; content: { text: string }[] } };
      expect(body.result.isError).toBe(true);
      expect(body.result.content[0]!.text).toBe(MCP_HOOKS_NO_SUBSCRIPTION_TEXT);
      expect(provider.calls).toBe(0);
    } finally {
      __setMcpHooksAccessDeps(null);
    }
  });

  it("хуки через MCP списываются по той же формуле с видом mcp_hooks", async () => {
    const info = await chargeAiUsage({
      userId: "u1",
      admin: false,
      billableKinds: "all",
      kind: "mcp_hooks",
      calls: [{ kind: "gw:hooks", model: "grok-4.20-0309-non-reasoning", promptTokens: 2000, completionTokens: 300, ok: true }],
    });
    expect(info).toMatchObject({ credits: 1, balance: 9, plan: "paid" });
    expect(bank.debits).toEqual([{ amount: 1, reason: "mcp_hooks" }]);
    expect(bank.rows[0]).toMatchObject({ kind: "mcp_hooks", credits_charged: 1 });
  });
});
