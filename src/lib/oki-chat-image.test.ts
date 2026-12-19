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

const storage = vi.hoisted(() => ({ downloads: [] as string[], missing: false }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    storage: {
      from: (bucket: string) => ({
        download: async (path: string) => {
          storage.downloads.push(bucket + ":" + path);
          if (storage.missing) return { data: null, error: { message: "not found" } };
          const bytes = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));
          return { data: { type: "image/png", arrayBuffer: async () => bytes.buffer }, error: null };
        },
      }),
    },
  },
}));

import { isOwnChatPath, prepareChatQuestion, questionWithImages } from "./chat-image-input.server";

const REF = "storage://chat-attachments/u-paid/chat/abc-qa-image.png";
const okBody = {
  status: 200,
  json: {
    choices: [{ message: { content: JSON.stringify({ intent: "help", day: null, period: null, answer: "На картинке один пиксель." }) } }],
    usage: { prompt_tokens: 100, completion_tokens: 10 },
  },
};

beforeEach(() => {
  gate.paid = true;
  storage.downloads = [];
  storage.missing = false;
  transport.mockReset();
  transport.mockImplementation(async () => okBody);
  __setXaiTestDeps({ transport: transport as never, paidCheck: async () => gate.paid });
  vi.stubEnv("OPENAI_API_KEY", "");
  vi.stubEnv("OKI_XAI_API_KEY", "test-key-not-real");
  vi.stubEnv("LOVABLE_API_KEY", "");
});
afterEach(() => {
  vi.unstubAllEnvs();
  __setXaiTestDeps({ transport: null, paidCheck: null });
});

function userContent(call = 0) {
  const body = transport.mock.calls[call]![0].body;
  return body.messages.find((m: { role: string }) => m.role === "user").content;
}

describe("картинки из вложений чата доходят до модели как изображения", () => {
  it("prepareChatQuestion: строка картинки уходит из текста, файл остаётся", () => {
    const q = ["Что на фото?", "Вложение: qa-image.png [image]: " + REF, "Вложение: план.txt [file]: storage://chat-attachments/u-paid/chat/x-plan.txt"].join("\n");
    const p = prepareChatQuestion(q);
    expect(p.imageCount).toBe(1);
    expect(p.imagePaths).toEqual(["u-paid/chat/abc-qa-image.png"]);
    expect(p.text).toContain("Что на фото?");
    expect(p.text).toContain("план.txt");
    expect(p.text).not.toContain("qa-image.png");
  });

  it("без картинок текст не меняется", () => {
    const q = "Как собрать ролик?\nВложение: план.txt [file]: storage://chat-attachments/u-paid/chat/x-plan.txt";
    expect(prepareChatQuestion(q)).toMatchObject({ text: q, imageCount: 0, imagePaths: [] });
  });

  it("isOwnChatPath: только своя папка", () => {
    expect(isOwnChatPath("u1", "u1/chat/a.png")).toBe(true);
    expect(isOwnChatPath("u1", "u2/chat/a.png")).toBe(false);
    expect(isOwnChatPath("u1", "u1/../u2/a.png")).toBe(false);
  });

  it("платный: в запросе к провайдеру картинка - image_url часть, а не текстовая строка", async () => {
    const res = await answerHelp({ question: "Что на фото?\nВложение: qa-image.png [image]: " + REF, context: ctx }, "u-paid");
    expect(res).toMatchObject({ ok: true, answer: { kind: "text" } });
    expect(JSON.stringify(res)).toContain("На картинке один пиксель.");
    expect(storage.downloads).toEqual(["chat-attachments:u-paid/chat/abc-qa-image.png"]);
    const content = userContent();
    expect(Array.isArray(content)).toBe(true);
    const image = content.find((p: { type: string }) => p.type === "image_url");
    expect(image.image_url.url).toMatch(/^data:image\/png;base64,/);
    const text = content.filter((p: { type: string }) => p.type === "text").map((p: { text: string }) => p.text).join("\n");
    expect(text).toContain("Что на фото?");
    expect(text).not.toContain("storage://");
    expect(JSON.stringify(transport.mock.calls[0]![0].body.messages[0])).toContain("приложены картинки");
  });

  it("только картинка без текста: модели ставится задача посмотреть на неё", async () => {
    await answerHelp({ question: "Вложение: qa-image.png [image]: " + REF, context: ctx }, "u-paid");
    const text = userContent().find((p: { type: string }) => p.type === "text").text;
    expect(text).toContain("Посмотри на картинку");
  });

  it("чужая картинка (папка другого человека) не читается и не уходит модели", async () => {
    const foreign = "storage://chat-attachments/u-other/chat/abc-secret.png";
    await answerHelp({ question: "Что тут?\nВложение: secret.png [image]: " + foreign, context: ctx }, "u-paid");
    expect(storage.downloads).toEqual([]);
    expect(JSON.stringify(transport.mock.calls[0]![0].body)).not.toContain("image_url");
    expect(JSON.stringify(transport.mock.calls[0]![0].body)).toContain("прочитать не получилось");
  });

  it("файл не нашёлся: отвечаем по тексту и честно говорим про картинку", async () => {
    storage.missing = true;
    const res = await answerHelp({ question: "Что на фото?\nВложение: qa-image.png [image]: " + REF, context: ctx }, "u-paid");
    expect(res.ok).toBe(true);
    expect(JSON.stringify(transport.mock.calls[0]![0].body)).not.toContain("image_url");
    expect(JSON.stringify(transport.mock.calls[0]![0].body)).toContain("прочитать не получилось");
  });

  it("провайдер вернул 400 на картинку: повтор без неё", async () => {
    // Первая попытка и её штатный повтор в режиме JSON (внутри обёртки) - обе с картинкой и обе 400.
    transport.mockImplementationOnce(async () => ({ status: 400, json: {} }));
    transport.mockImplementationOnce(async () => ({ status: 400, json: {} }));
    const res = await answerHelp({ question: "Что на фото?\nВложение: qa-image.png [image]: " + REF, context: ctx }, "u-paid");
    expect(res.ok).toBe(true);
    expect(transport).toHaveBeenCalledTimes(3);
    expect(JSON.stringify(transport.mock.calls[0]![0].body)).toContain("image_url");
    expect(JSON.stringify(transport.mock.calls[2]![0].body)).not.toContain("image_url");
  });

  it("не платный: заглушка подписки, файл не читается, провайдер не вызывается", async () => {
    gate.paid = false;
    const res = await answerHelp({ question: "Что на фото?\nВложение: qa-image.png [image]: " + REF, context: ctx }, "u-paid");
    expect(res).toMatchObject({ ok: false, blocked: "subscription" });
    expect(storage.downloads).toEqual([]);
    expect(transport).not.toHaveBeenCalled();
  });

  it("обычное сообщение без вложений: строка уходит строкой, как раньше", async () => {
    await answerHelp({ question: "Как собрать первый ролик для салона?", context: ctx }, "u-paid");
    expect(typeof userContent()).toBe("string");
    expect(userContent()).toBe("Как собрать первый ролик для салона?");
  });

  it("questionWithImages: считает потерянные картинки", () => {
    expect(questionWithImages({ text: "", imagePaths: [], imageCount: 2 }, 0)).toContain("2 картинок");
  });
});
