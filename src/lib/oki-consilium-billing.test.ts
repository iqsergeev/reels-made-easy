import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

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
      usage.recordAiUsage({
        kind: p.kind ?? "chat",
        model: "grok-4.20-0309-non-reasoning",
        ...provider.usage,
        ok: true,
      });
      return JSON.stringify({ intent: "help", day: null, period: null, answer: provider.answer });
    }),
    callAiModelTextStream: vi.fn(
      async (p: { kind?: string; onDelta?: (chunk: string) => void }) => {
        p.onDelta?.(
          JSON.stringify({ intent: "help", day: null, period: null, answer: provider.answer }),
        );
        provider.calls += 1;
        usage.recordAiUsage({
          kind: p.kind ?? "chat",
          model: "grok-4.20-0309-non-reasoning",
          ...provider.usage,
          ok: true,
        });
        return JSON.stringify({ intent: "help", day: null, period: null, answer: provider.answer });
      },
    ),
    stripJsonFence: (t: string) => t,
  };
});
vi.mock("@tanstack/react-start", () => {
  const b: unknown = new Proxy(function () {}, { get: () => () => b });
  return { createServerFn: () => b, createServerOnlyFn: (f: unknown) => f };
});
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("./keep-alive.server", () => ({ keepAlive: <T>(p: T) => p }));
const quota = vi.hoisted(() => ({
  consume: vi.fn(async (): Promise<{ ok: boolean; error?: string }> => ({ ok: true })),
}));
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
      real.checkOkiAccess(userId, {
        isPaid: async () => true,
        isAdmin: async () => false,
        isConfigured: () => true,
      }),
  };
});

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
vi.mock("./user-features", async (orig) => ({
  ...(await orig<typeof import("./user-features")>()),
  loadUserFeatures: async () => ({ admin: true }),
}));
import { __setBillingTestDeps, type UsageLedgerRow } from "./oki-billing.server";
import { answerHelp } from "./cabinet-help.functions";
import { __setConsiliumFetch, runConsilium } from "./consilium.server";
import { consiliumExtraCredits, creditsForPurchase } from "./consilium-pricing";
import { okiBillingLine } from "./credits";
import { normalizeOkiAnswerDashes, normalizeOkiDashes } from "./oki-dashes";
import { cleanHelpTurn } from "./chat-help-turns";

const PERIOD_END = "2027-01-15T09:00:00.000Z";
const bank = vi.hoisted(() => ({
  balance: 10,
  admin: false,
  plan: "paid" as "paid" | "free",
  allowance: 2500,
  debits: [] as Array<{ amount: number; reason: string }>,
  rows: [] as UsageLedgerRow[],
}));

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
    account: async () => ({
      balance: bank.balance,
      allowance: bank.allowance,
      periodEnd: PERIOD_END,
      plan: bank.plan,
    }),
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

const captured: string[] = [];
let geminiWorks = false;
let editorWorks = true;
const oldKey = process.env["KIE_API_KEY"];
const oldDisabled = process.env["CONSILIUM_DISABLED"];
const oldRate = process.env["AI_USD_RUB_RATE"];

beforeEach(() => {
  process.env["KIE_API_KEY"] = "test-key";
  delete process.env["CONSILIUM_DISABLED"];
  process.env["AI_USD_RUB_RATE"] = "100";
  bank.balance = 100;
  provider.usage = { promptTokens: 13340, completionTokens: 499 };
  provider.answer = "Начни с истории — она цепляет зрителя.";
  captured.length = 0;
  geminiWorks = false;
  editorWorks = true;
  __setConsiliumFetch((async (url: string, init?: RequestInit) => {
    const u = String(url);
    captured.push(String(init?.body ?? ""));
    const reply = "Вот заход для карусели — личная история. Прайс-лист на 10–20 дней.";
    if (u.includes("gemini") && !geminiWorks) return new Response("{}", { status: 500 });
    if (u.includes("grok") && !editorWorks) return new Response("{}", { status: 500 });
    const payload = u.includes("anthropic")
      ? {
          content: [{ type: "text", text: reply }],
          usage: { input_tokens: 3064, output_tokens: 403 },
        }
      : u.includes("gemini")
        ? {
            choices: [{ message: { content: reply } }],
            usage: { prompt_tokens: 2000, completion_tokens: 200 },
          }
        : u.includes("grok")
          ? {
              output: [{ type: "message", content: [{ type: "output_text", text: reply }] }],
              usage: { input_tokens: 2856, output_tokens: 2507 },
            }
          : {
              output: [{ type: "message", content: [{ type: "output_text", text: reply }] }],
              usage: { input_tokens: 2035, output_tokens: 214 },
            };
    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as unknown as typeof fetch);
});

afterAll(() => {
  __setConsiliumFetch(null);
  __setBillingTestDeps(null);
  for (const [k, v] of [
    ["KIE_API_KEY", oldKey],
    ["CONSILIUM_DISABLED", oldDisabled],
    ["AI_USD_RUB_RATE", oldRate],
  ] as const) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

const analysisHistory = [
  { role: "user" as const, text: "Разбери @alex.sergeev_live" },
  {
    role: "assistant" as const,
    text: "Разбор @alex.sergeev_live: лучше всего зашла личная история.",
  },
];

function expectedCredits(): number {
  const calls = bank.rows
    .filter(
      (r) =>
        r.kind !== "oki_memory" &&
        !/memory|greeting/.test(r.call_kind) &&
        r.call_kind !== "consilium" &&
        !String(r.note ?? "").includes("failed"),
    )
    .map((r) => ({
      model: r.model,
      promptTokens: r.prompt_tokens,
      completionTokens: r.completion_tokens,
      ok: true,
    }));
  return creditsForPurchase(calls, 100);
}

describe("списание за консилиум OKI", () => {
  it("доплата не включает уже списанный обычный ответ", () => {
    expect(consiliumExtraCredits(13, 1)).toBe(12);
    expect(consiliumExtraCredits(1, 1)).toBe(0);
    expect(consiliumExtraCredits(13, 0)).toBe(13);
  });

  const cases = [
    {
      name: "обычный чат",
      question: "расскажи подробно про медиаплан?",
      context: { section: "chat" },
      admin: false,
    },
    {
      name: "быстрый ответ после разбора, админ",
      question: "Сделать карусель",
      context: {
        section: "chat",
        history: analysisHistory,
        chatAccount: { platform: "instagram", username: "alex.sergeev_live" },
      },
      admin: true,
    },
    {
      name: "идеи для карточки",
      question: "Предложи три идеи для карусели о продажах",
      context: { section: "chat" },
      admin: true,
    },
  ];

  for (const c of cases) {
    it(c.name + ": итог равен цене консилиума и полностью виден под ответом", async () => {
      bank.admin = c.admin;
      const res = await answerHelp(
        { question: c.question, context: c.context as never, model: "consilium" },
        "u1",
        "turn-consilium",
      );
      expect(res.ok).toBe(true);
      if (!res.ok || res.answer.kind !== "text") throw new Error("no answer");
      expect(res.answer.text).toContain("Консилиум: над ответом работали 3 из 4 участников.");
      expect(res.answer.text).not.toMatch(/[‒–—―]/);
      expect(res.answer.text).toContain("карусели - личная история");
      const total = expectedCredits();
      expect(total).toBeGreaterThan(1);
      expect(bank.debits).toEqual([
        { amount: 1, reason: "oki_chat" },
        { amount: total - 1, reason: "oki_consilium" },
      ]);
      expect(res.answer.billing).toMatchObject({ credits: total, balance: 100 - total });
      expect(100 - bank.balance).toBe(total);
      expect(bank.rows.reduce((s, r) => s + r.credits_charged, 0)).toBe(total);
      expect(bank.rows.find((r) => r.call_kind === "consilium")?.turn_id).toBe("turn-consilium");
      expect(okiBillingLine(res.answer.billing as never)).toContain(String(total) + " ");
    });
  }

  it("не ответивший участник не входит в цену", async () => {
    const first = await answerHelp(
      { question: "расскажи подробно про медиаплан?", context: { section: "chat" } as never },
      "u1",
      "a",
    );
    expect(first.ok && first.answer.billing?.credits).toBeTruthy();
    const three = first.ok ? first.answer.billing!.credits : 0;
    bank.debits = [];
    geminiWorks = true;
    const second = await answerHelp(
      { question: "расскажи подробно про медиаплан?", context: { section: "chat" } as never },
      "u1",
      "b",
    );
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.answer.kind === "text" && second.answer.text).toContain("4 из 4");
    expect(second.answer.billing!.credits).toBeGreaterThanOrEqual(three);
    expect(bank.debits.reduce((s, d) => s + d.amount, 0)).toBe(second.answer.billing!.credits);
  });

  it("отдельная модель тоже списывает одну итоговую цену", async () => {
    bank.admin = true;
    const res = await answerHelp(
      {
        question: "расскажи подробно про медиаплан?",
        context: { section: "chat" } as never,
        model: "claude-opus-5-6",
      },
      "u1",
      "single",
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const total = expectedCredits();
    expect(res.answer.billing?.credits).toBe(total);
    expect(100 - bank.balance).toBe(total);
  });

  it("своя нейросеть - обычный ответ за 1 кредит", async () => {
    const deltas: string[] = [];
    const res = await answerHelp(
      {
        question: "расскажи подробно про медиаплан?",
        context: { section: "chat" } as never,
        model: "own",
      },
      "u1",
      "own",
      (delta, full) => {
        deltas.push(delta, full);
      },
    );
    expect(res.ok).toBe(true);
    if (!res.ok || res.answer.kind !== "text") return;
    expect(bank.debits).toEqual([{ amount: 1, reason: "oki_chat" }]);
    expect(res.answer.billing?.credits).toBe(1);
    expect(res.answer.text).not.toMatch(/[‒–—―]/);
    for (const d of deltas) expect(d).not.toMatch(/[‒–—―]/);
  });

  it("если консилиум не собрался, списывается только обычный ответ", async () => {
    editorWorks = false;
    const res = await answerHelp(
      {
        question: "расскажи подробно про медиаплан?",
        context: { section: "chat" } as never,
        model: "consilium",
      },
      "u1",
      "fallback",
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(bank.debits).toEqual([{ amount: 1, reason: "oki_chat" }]);
    expect(res.answer.billing?.credits).toBe(1);
  });

  it("неудачная доплата не показывается как списанная, а успешная доплата видна", async () => {
    bank.balance = 5;
    bank.admin = true;
    const res = await answerHelp(
      {
        question: "расскажи подробно про медиаплан?",
        context: { section: "chat" } as never,
        model: "consilium",
      },
      "u1",
      "low",
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(bank.debits).toEqual([{ amount: 1, reason: "oki_chat" }]);
    expect(res.answer.billing).toMatchObject({ credits: 1, balance: 4 });
  });
});

describe("короткий дефис в ответах OKI", () => {
  it("заменяет длинные и средние тире и сохраняет обычные дефисы", () => {
    expect(normalizeOkiDashes("аккаунт — все связаны")).toBe("аккаунт - все связаны");
    expect(normalizeOkiDashes("— Ответ—слово\n10–20 дней, прайс-лист")).toBe(
      "- Ответ-слово\n10-20 дней, прайс-лист",
    );
  });

  it("обрабатывает карточки, хуки и сохранённую историю, не меняя сообщение пользователя", () => {
    const hooks = normalizeOkiAnswerDashes({
      kind: "hooks",
      text: "Хуки — ниже",
      items: [{ angle: "а—б", label: "в — г", text: "д — е" }],
    });
    expect(JSON.stringify(hooks)).not.toContain("—");
    const turn = cleanHelpTurn({
      id: "t",
      at: 1,
      user: "Мой текст — мой",
      answer: { kind: "text", text: "Ответ — здесь", observations: ["Подробнее — тут"] },
    });
    expect(turn?.user).toBe("Мой текст — мой");
    expect(turn?.answer).toEqual({
      kind: "text",
      text: "Ответ - здесь",
      observations: ["Подробнее - тут"],
    });
  });

  it("консилиум возвращает короткий дефис и на русском, и на английском", async () => {
    for (const lang of ["ru", "en"] as const) {
      captured.length = 0;
      const out = await runConsilium({ question: "дай идеи", draft: "черновик", lang });
      expect(out.applied).toBe(true);
      if (out.applied) expect(out.text).not.toMatch(/[‒–—―]/);
      expect(captured.length).toBeGreaterThanOrEqual(4);
      for (const c of captured)
        expect(c).toContain(
          lang === "ru" ? "Длинные и средние тире запрещены" : "Never use em dashes",
        );
    }
  });
});
