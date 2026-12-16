import { beforeEach, describe, expect, it, vi } from "vitest";

// Единственная точка обращения к модели - callAiModelText (шлюз ИИ). Подменяем её: настоящих запросов нет.
const provider = vi.hoisted(() => ({
  call: vi.fn(async () => JSON.stringify({ intent: "help", day: null, period: null, answer: "Прикрепи видео прямо в чате." })),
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

const gate = vi.hoisted(() => ({
  paid: false,
  admin: false,
  configured: true,
  textMode: "openai-smart" as "openai-smart" | "grok" | "unavailable",
}));
// В тестах реальные ключи отключены. Настроенный маршрут имитируем отдельно от прав подписки.
vi.mock("./oki-text-mode.server", () => ({ okiTextMode: () => gate.textMode }));
vi.mock("./oki-gate.server", async () => {
  const real = await vi.importActual<typeof import("./oki-gate.server")>("./oki-gate.server");
  return {
    ...real,
    checkOkiAccess: (userId: string, deps?: never) =>
      real.checkOkiAccess(
        userId,
        deps ?? {
          isPaid: async () => gate.paid,
          isAdmin: async () => gate.admin,
          isConfigured: () => gate.configured,
        },
      ),
  };
});

import { decideOkiBlock, okiBlockFromText, okiBlockText } from "./oki-gate";
import { checkOkiAccess } from "./oki-gate.server";
import { answerHelp, streamAnswerHelpVoice } from "./cabinet-help.functions";

const ctx = { section: "chat" } as never;

beforeEach(() => {
  provider.call.mockClear();
  gate.paid = false;
  gate.admin = false;
  gate.configured = true;
  gate.textMode = "openai-smart";
});

describe("решение заглушки OKI", () => {
  it("без подписки - subscription, с подпиской и у владельца - можно, без ключа - not_configured", () => {
    expect(decideOkiBlock({ enabled: true, paid: false, admin: false, configured: true })).toBe("subscription");
    expect(decideOkiBlock({ enabled: true, paid: true, admin: false, configured: true })).toBeNull();
    expect(decideOkiBlock({ enabled: true, paid: false, admin: true, configured: true })).toBeNull();
    expect(decideOkiBlock({ enabled: true, paid: true, admin: false, configured: false })).toBe("not_configured");
    expect(decideOkiBlock({ enabled: true, paid: true, admin: true, configured: false })).toBe("not_configured");
  });
  it("флаг выключен - заглушки нет", async () => {
    expect(decideOkiBlock({ enabled: false, paid: false, admin: false, configured: false })).toBeNull();
    const deps = { enabled: false, isPaid: vi.fn(), isAdmin: vi.fn(), isConfigured: () => false };
    expect(await checkOkiAccess("u1", deps as never)).toBeNull();
    expect(deps.isPaid).not.toHaveBeenCalled();
  });
  it("текст заглушки без «тариф» и без длинного тире, карточка узнаётся по тексту", () => {
    for (const kind of ["subscription", "not_configured"] as const) {
      for (const lang of ["ru", "en"] as const) {
        const t = okiBlockText(kind, lang);
        expect(t).not.toMatch(/тариф|—/i);
        expect(okiBlockFromText(t)).toBe(kind);
      }
    }
    expect(okiBlockFromText("Привет")).toBeNull();
  });
});

describe("сервер: модель не вызывается без подписки", () => {
  it("без подписки чат отвечает blocked и не обращается к модели", async () => {
    const res = await answerHelp({ question: "Как собрать первый ролик?", context: ctx }, "u1");
    expect(res).toMatchObject({ ok: false, blocked: "subscription" });
    expect(provider.call).not.toHaveBeenCalled();
  });
  it("приветствие и голосовой вопрос тоже не доходят до модели", async () => {
    expect(await answerHelp({ question: "Привет", context: ctx }, "u1")).toMatchObject({ blocked: "subscription" });
    expect(await answerHelp({ question: "Как собрать ролик?", context: ctx, voice: true }, "u1")).toMatchObject({ blocked: "subscription" });
    const events: any[] = [];
    await streamAnswerHelpVoice({ question: "Как собрать ролик?", context: ctx }, "u1", (e) => events.push(e));
    expect(events.at(-1)).toMatchObject({ type: "done", ok: false, blocked: "subscription" });
    expect(provider.call).not.toHaveBeenCalled();
  });
  it("без ключа ИИ - not_configured, модель не вызывается даже у платного", async () => {
    gate.paid = true;
    gate.configured = false;
    const res = await answerHelp({ question: "Как собрать первый ролик?", context: ctx }, "u1");
    expect(res).toMatchObject({ ok: false, blocked: "not_configured" });
    expect(provider.call).not.toHaveBeenCalled();
  });
  it("с подпиской модель вызывается и ответ приходит", async () => {
    gate.paid = true;
    const res = await answerHelp({ question: "Как собрать первый ролик?", context: ctx }, "u1");
    expect(res).toMatchObject({ ok: true, intent: "help", answer: { kind: "text", text: "Прикрепи видео прямо в чате." } });
    expect(provider.call).toHaveBeenCalledTimes(1);
  });
  it("владелец без подписки получает ответ от модели", async () => {
    gate.admin = true;
    gate.textMode = "grok";
    const res = await answerHelp({ question: "Как собрать первый ролик?", context: ctx }, "u1");
    expect(res).toMatchObject({ ok: true, intent: "help", answer: { kind: "text", text: "Прикрепи видео прямо в чате." } });
    expect(provider.call).toHaveBeenCalledTimes(1);
  });
  it("случайная конфигурация ключа не даёт платному чату вызвать недоступный маршрут", async () => {
    gate.paid = true;
    gate.textMode = "unavailable";
    await expect(answerHelp({ question: "Как собрать первый ролик?", context: ctx }, "u1"))
      .resolves.toMatchObject({ ok: false, blocked: "not_configured" });
    expect(provider.call).not.toHaveBeenCalled();
  });
  it("общая подсказка о старте доступна без ключа, но не открывает ответ модели", async () => {
    gate.configured = false;
    gate.textMode = "unavailable";
    await expect(answerHelp({ question: "Привет, что делать в системе?", context: ctx }, "u1"))
      .resolves.toMatchObject({ ok: true, intent: "help", answer: { kind: "text", cta: "unpack" } });
    gate.configured = true;
    await expect(answerHelp({ question: "Как собрать первый ролик?", context: ctx }, "u1"))
      .resolves.toMatchObject({ ok: false, blocked: "subscription" });
    expect(provider.call).not.toHaveBeenCalled();
  });

  it("без подписки текст заглушки - понятно про подписку, без «тариф» и длинного тире", async () => {
    const res = await answerHelp({ question: "тест", context: ctx }, "u1");
    expect(res).toMatchObject({
      ok: false,
      blocked: "subscription",
      error: "Чтобы OKI отвечал, оформи подписку. Чат и голос OKI работают по подписке - оформи её, и я сразу отвечу.",
    });
    expect(provider.call).not.toHaveBeenCalled();
  });
  it("голос без подписки получает тот же текст заглушки", async () => {
    const events: any[] = [];
    await streamAnswerHelpVoice({ question: "тест", context: ctx }, "u1", (e) => events.push(e));
    expect(events.at(-1)).toMatchObject({ type: "done", ok: false, blocked: "subscription", error: okiBlockText("subscription", "ru") });
  });
  it("прежний текст заглушки из истории тоже узнаётся как карточка подписки", () => {
    expect(okiBlockFromText("Я бы с радостью, но это доступно на подписке. Подключи подписку - и я сразу возьмусь.")).toBe("subscription");
  });
});
