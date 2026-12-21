import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SMART_FAST, SMART_FLAGSHIP, resolveGatewayCall } from "@/lib/ai-models";
import { callAiModelText } from "@/lib/ai-model-call.server";
import { __setXaiTestDeps, OkiNotPaidError } from "@/lib/ai-client.server";
import { __setOpenAiTestDeps, OpenAiHttpError, normalizeOpenAiModel } from "@/lib/openai-client.server";
import { collectAiUsage } from "@/lib/ai-usage.server";
import { priceForModel } from "@/lib/ai-pricing";

const openAiCalls: Array<{ path: string; body: Record<string, unknown> }> = [];
const xaiCalls: Array<{ body: Record<string, unknown> }> = [];

beforeEach(() => {
  openAiCalls.length = 0;
  xaiCalls.length = 0;
  vi.stubEnv("OPENAI_API_KEY", "synthetic-openai-key");
  vi.stubEnv("OKI_XAI_API_KEY", "synthetic-xai-key");
  vi.stubEnv("AI_PROVIDER", "xai");
  __setXaiTestDeps({
    paidCheck: async (uid) => uid === "paid-user",
    transport: async ({ body }) => {
      xaiCalls.push({ body });
      return {
        status: 200,
        json: {
          choices: [{ message: { content: "grok-reply" } }],
          usage: { prompt_tokens: 100, completion_tokens: 20 },
        },
      };
    },
  });
  __setOpenAiTestDeps({
    transport: async ({ path, body }) => {
      openAiCalls.push({ path, body });
      return {
        status: 200,
        json: {
          output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: "openai-reply" }] }],
          usage: { input_tokens: 240, output_tokens: 60 },
        },
      };
    },
  });
});

afterEach(() => {
  __setOpenAiTestDeps({ transport: null });
  __setXaiTestDeps({ transport: null, paidCheck: null });
  vi.unstubAllEnvs();
});

describe("прямой маршрут OpenAI для текстового чата OKI", () => {
  it("снимает префикс openai/ с имён моделей для прямого OpenAI API", () => {
    expect(normalizeOpenAiModel("openai/gpt-5.4-mini")).toBe("gpt-5.4-mini");
    expect(normalizeOpenAiModel("openai/gpt-6-astra")).toBe("gpt-6-astra");
    expect(normalizeOpenAiModel("gpt-5.4-mini")).toBe("gpt-5.4-mini");
  });

  it("направляет короткий вопрос OKI в gpt-5.4-mini и сложный в gpt-6-astra напрямую через OpenAI Responses API", async () => {
    const fastText = await callAiModelText({
      call: resolveGatewayCall(null, "Привет"),
      instructions: "ты OKI",
      input: "Привет",
      userId: "paid-user",
      kind: "chat-help",
      preferOpenAi: true,
    });
    expect(fastText).toBe("openai-reply");
    expect(openAiCalls).toHaveLength(1);
    expect(openAiCalls[0]!.path).toBe("/v1/responses");
    expect(openAiCalls[0]!.body["model"]).toBe(normalizeOpenAiModel(SMART_FAST.model));
    expect(openAiCalls[0]!.body).not.toHaveProperty("reasoning");

    const flagshipText = await callAiModelText({
      call: resolveGatewayCall(null, "Напиши сценарий рилса про кофе"),
      instructions: "ты OKI",
      input: "Напиши сценарий рилса про кофе",
      userId: "paid-user",
      kind: "chat-help",
      preferOpenAi: true,
    });
    expect(flagshipText).toBe("openai-reply");
    expect(openAiCalls).toHaveLength(2);
    expect(openAiCalls[1]!.body["model"]).toBe(normalizeOpenAiModel(SMART_FLAGSHIP.model));
    expect(openAiCalls[1]!.body["reasoning"]).toEqual({ effort: "low" });
    expect(xaiCalls).toHaveLength(0);
  });

  it("не переключает остальные вызовы сайта (без preferOpenAi) с xAI на OpenAI", async () => {
    const text = await callAiModelText({
      call: { surface: "responses", model: "openai/gpt-5.4-mini" },
      instructions: "сделай план карусели",
      input: "кофе",
      userId: "paid-user",
      kind: "carousel-plan",
    });
    expect(text).toBe("grok-reply");
    expect(xaiCalls).toHaveLength(1);
    expect(openAiCalls).toHaveLength(0);
  });

  it("сохраняет платную проверку подписки: без подписки OpenAI не вызывается", async () => {
    await expect(
      callAiModelText({
        call: SMART_FAST,
        instructions: "ты OKI",
        input: "Привет",
        userId: "free-user",
        kind: "chat-help",
        preferOpenAi: true,
      }),
    ).rejects.toBeInstanceOf(OkiNotPaidError);
    expect(openAiCalls).toHaveLength(0);
  });

  it("записывает токены OpenAI для списания кредитов и знает цены моделей", async () => {
    const { result, calls } = await collectAiUsage(() =>
      callAiModelText({
        call: SMART_FAST,
        instructions: "ты OKI",
        input: "Привет",
        userId: "paid-user",
        kind: "chat-help",
        preferOpenAi: true,
      }),
    );
    expect(result).toBe("openai-reply");
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      kind: "chat-help",
      model: "gpt-5.4-mini",
      promptTokens: 240,
      completionTokens: 60,
      ok: true,
    });
    expect(priceForModel("gpt-5.4-mini")).toMatchObject({ known: true, price: { inputPerM: 0.75, outputPerM: 4.5 } });
    expect(priceForModel("openai/gpt-6-astra")).toMatchObject({ known: true, price: { inputPerM: 10, outputPerM: 50 } });
  });

  it("бросает OpenAiHttpError при HTTP-ошибке OpenAI", async () => {
    __setOpenAiTestDeps({
      transport: async () => ({ status: 400, json: { error: { message: "bad image" } } }),
    });
    await expect(
      callAiModelText({
        call: SMART_FAST,
        instructions: "ты OKI",
        input: "Привет",
        userId: "paid-user",
        kind: "chat-help",
        preferOpenAi: true,
      }),
    ).rejects.toMatchObject({ name: "OpenAiHttpError", status: 400 });
    expect(new OpenAiHttpError(429).status).toBe(429);
  });

  it("переключается на xAI при HTTP 429 (исчерпан баланс/лимит OpenAI) и 5xx", async () => {
    __setOpenAiTestDeps({
      transport: async () => ({ status: 429, json: { error: { code: "credit_balance_exhausted" } } }),
    });
    const text429 = await callAiModelText({
      call: SMART_FAST,
      instructions: "ты OKI",
      input: "Зачем подключать соцсети?",
      userId: "paid-user",
      kind: "chat-help",
      preferOpenAi: true,
    });
    expect(text429).toBe("grok-reply");
    expect(xaiCalls).toHaveLength(1);

    __setOpenAiTestDeps({
      transport: async () => ({ status: 503, json: { error: { message: "overloaded" } } }),
    });
    const text503 = await callAiModelText({
      call: SMART_FAST,
      instructions: "ты OKI",
      input: "Зачем подключать соцсети?",
      userId: "paid-user",
      kind: "chat-help",
      preferOpenAi: true,
    });
    expect(text503).toBe("grok-reply");
    expect(xaiCalls).toHaveLength(2);
  });
});
