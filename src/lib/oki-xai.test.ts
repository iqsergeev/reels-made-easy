import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Провайдер Grok (xAI) подменён моком транспорта: настоящих запросов и настоящего ключа нет.
vi.mock("@tanstack/react-start", () => {
  const b: any = new Proxy(function () {}, { get: () => () => b });
  return { createServerFn: () => b, createServerOnlyFn: (f: unknown) => f };
});
vi.mock("@lovable.dev/ai-gateway", () => ({
  generateResponse: vi.fn(async () => {
    throw new Error("lovable gateway must not be called");
  }),
  generateChatCompletion: vi.fn(async () => {
    throw new Error("lovable gateway must not be called");
  }),
  streamResponse: vi.fn(async () => {
    throw new Error("lovable gateway must not be called");
  }),
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("./keep-alive.server", () => ({ keepAlive: <T,>(p: T) => p }));
vi.mock("./onboarding-chat.functions", () => ({
  consumeOnboardingAiCall: vi.fn(async () => ({ ok: true })),
  saveHelpTurnFor: vi.fn(async () => {}),
}));
vi.mock("./publish-status.server", () => ({ loadPublications: vi.fn(async () => []) }));
vi.mock("./social-accounts.server", () => ({ loadSocialAccounts: vi.fn(async () => []) }));
vi.mock("./next-step.server", () => ({ loadAccountFacts: vi.fn(async () => null) }));
vi.mock("./oki-sales.server", () => ({
  loadSalesContext: vi.fn(async () => null),
  salesStateLine: vi.fn(() => ""),
  answerPlanQuestion: vi.fn(async () => "x"),
}));
vi.mock("./oki-act.server", () => ({
  loadLastAskAct: vi.fn(async () => null),
  loadOkiActWithoutAsking: vi.fn(async () => false),
}));

const gate = vi.hoisted(() => ({ paid: false }));
vi.mock("./oki-gate.server", async () => {
  const real = await vi.importActual<typeof import("./oki-gate.server")>("./oki-gate.server");
  return {
    ...real,
    // Настоящая проверка ключа (process.env), подписка - из теста.
    checkOkiAccess: (userId: string) =>
      real.checkOkiAccess(userId, {
        isPaid: async () => gate.paid,
        isAdmin: async () => false,
        isConfigured: () =>
          Boolean(process.env["OKI_XAI_API_KEY"]?.trim() || process.env["LOVABLE_API_KEY"]?.trim()),
      }),
  };
});

import { __setXaiTestDeps, OKI_XAI_DEFAULT_MODEL, OkiNotPaidError, xaiChatText } from "./ai-client.server";
import { answerHelp, streamAnswerHelpVoice } from "./cabinet-help.functions";

const ctx = { section: "chat" } as never;
const transport = vi.fn();

beforeEach(() => {
  gate.paid = false;
  transport.mockReset();
  transport.mockImplementation(async (req: { body: any; onSse?: (d: string) => void }) => {
    if (req.body.stream) {
      req.onSse?.(JSON.stringify({ choices: [{ delta: { content: "Открой Цех " } }] }));
      req.onSse?.(JSON.stringify({ choices: [{ delta: { content: "и выбери подложку." } }] }));
      req.onSse?.(JSON.stringify({ choices: [], usage: { prompt_tokens: 50, completion_tokens: 8 } }));
      req.onSse?.("[DONE]");
      return { status: 200 };
    }
    return {
      status: 200,
      json: {
        choices: [
          {
            message: {
              content: JSON.stringify({ intent: "help", day: null, period: null, answer: "Загрузи подложки в Цехе." }),
            },
          },
        ],
        usage: { prompt_tokens: 100, completion_tokens: 10 },
      },
    };
  });
  __setXaiTestDeps({ transport: transport as never, paidCheck: async () => gate.paid });
  vi.stubEnv("OPENAI_API_KEY", "");
  vi.stubEnv("OKI_XAI_API_KEY", "test-key-not-real");
  vi.stubEnv("LOVABLE_API_KEY", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
  __setXaiTestDeps({ transport: null, paidCheck: null });
});

describe("OKI через Grok (xAI): только платные", () => {
  it("платный - вызывается xAI, ответ модели приходит в чат", async () => {
    gate.paid = true;
    const res = await answerHelp({ question: "Как собрать первый ролик для салона?", context: ctx }, "u-paid");
    expect(res).toMatchObject({ ok: true, intent: "help", answer: { kind: "text" } });
    expect(JSON.stringify(res)).toContain("Загрузи подложки в Цехе.");
    expect(transport).toHaveBeenCalledTimes(1);
    const body = transport.mock.calls[0]![0].body;
    expect(body.model).toBe(OKI_XAI_DEFAULT_MODEL);
    expect(body.response_format?.type).toBe("json_schema");
  });

  it("неоплаченный - заглушка подписки, xAI не вызывается", async () => {
    gate.paid = false;
    const res = await answerHelp({ question: "Как собрать первый ролик для салона?", context: ctx }, "u-free");
    expect(res).toMatchObject({ ok: false, blocked: "subscription" });
    const events: any[] = [];
    await streamAnswerHelpVoice({ question: "Как собрать ролик?", context: ctx }, "u-free", (e) => events.push(e));
    expect(events.at(-1)).toMatchObject({ type: "done", ok: false, blocked: "subscription" });
    expect(transport).not.toHaveBeenCalled();
  });

  it("нет ключа - заглушка «настройка не завершена», xAI не вызывается даже у платного", async () => {
    gate.paid = true;
    vi.stubEnv("OKI_XAI_API_KEY", "");
    const res = await answerHelp({ question: "Как собрать первый ролик для салона?", context: ctx }, "u-paid");
    expect(res).toMatchObject({ ok: false, blocked: "not_configured" });
    expect(transport).not.toHaveBeenCalled();
  });

  it("обёртка сама проверяет подписку: без неё вызова нет даже в обход чата", async () => {
    gate.paid = false;
    await expect(
      xaiChatText({ userId: "u-free", kind: "test", messages: [{ role: "user", content: "hi" }] }),
    ).rejects.toBeInstanceOf(OkiNotPaidError);
    await expect(
      xaiChatText({ userId: null, kind: "test", messages: [{ role: "user", content: "hi" }] }),
    ).rejects.toBeInstanceOf(OkiNotPaidError);
    expect(transport).not.toHaveBeenCalled();
  });

  it("голос у платного - потоковый ответ xAI, текст доходит до озвучки", async () => {
    gate.paid = true;
    const events: any[] = [];
    await streamAnswerHelpVoice({ question: "Что мне делать дальше с роликами?", context: ctx }, "u-paid", (e) => events.push(e));
    expect(transport).toHaveBeenCalledTimes(1);
    expect(transport.mock.calls[0]![0].body.stream).toBe(true);
    const done = events.at(-1);
    expect(done).toMatchObject({ type: "done", ok: true });
    expect(JSON.stringify(done)).toContain("Открой Цех");
  });

  it("сбой xAI у платного - короткая подсказка вместо ошибки", async () => {
    gate.paid = true;
    transport.mockImplementation(async () => ({ status: 500, json: {} }));
    const res = await answerHelp({ question: "Как собрать первый ролик для салона?", context: ctx }, "u-paid");
    expect(res.ok).toBe(true);
  });
});
