import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const lovable = vi.hoisted(() => ({ generateResponse: vi.fn(async () => ({ output_text: "from-lovable" })) }));
vi.mock("@lovable.dev/ai-gateway", () => ({ generateResponse: lovable.generateResponse }));

import { __setXaiTestDeps } from "./ai-client.server";
import { GatewayError, generateResponse, responsesToMessages } from "./ai-gateway.server";

const transport = vi.fn();
const paidCheck = vi.fn(async () => false);

beforeEach(() => {
  transport.mockReset();
  lovable.generateResponse.mockClear();
  paidCheck.mockClear();
  transport.mockImplementation(async () => ({
    status: 200,
    json: { choices: [{ message: { content: JSON.stringify({ hooks: ["Хук 1", "Хук 2"] }) } }], usage: { prompt_tokens: 10, completion_tokens: 5 } },
  }));
  __setXaiTestDeps({ transport: transport as never, paidCheck });
  vi.stubEnv("OKI_XAI_API_KEY", "test-key-not-real");
});

afterEach(() => {
  vi.unstubAllEnvs();
  __setXaiTestDeps({ transport: null, paidCheck: null });
});

const params = {
  model: "openai/gpt-6-astra",
  instructions: "Пиши хуки",
  input: "Ниша: кофейня",
  text: { format: { type: "json_schema", name: "hooks", strict: true, schema: { type: "object", properties: { hooks: { type: "array", items: { type: "string" } } }, required: ["hooks"] } } },
};

describe("общий слой ИИ сайта", () => {
  it("при ключе xAI - Grok вместо шлюза, JSON-схема сохраняется, ответ в форме output_text", async () => {
    const res = await generateResponse(params);
    expect(JSON.parse(res.output_text)).toEqual({ hooks: ["Хук 1", "Хук 2"] });
    expect(res.output[0]!.content[0]!.text).toBe(res.output_text);
    expect(lovable.generateResponse).not.toHaveBeenCalled();
    const body = transport.mock.calls[0]![0].body;
    expect(body.model).toBe("grok-4.20-0309-non-reasoning");
    expect(body.response_format.type).toBe("json_schema");
    expect(body.messages[0]).toEqual({ role: "system", content: "Пиши хуки" });
  });

  it("не требует подписки: функции сайта (Распаковка, Цех) держат свои правила доступа", async () => {
    await generateResponse(params);
    expect(paidCheck).not.toHaveBeenCalled();
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it("схему отклонили (400) - повтор в режиме json_object", async () => {
    transport.mockImplementationOnce(async () => ({ status: 400, json: {} }));
    const res = await generateResponse(params);
    expect(JSON.parse(res.output_text).hooks).toHaveLength(2);
    expect(transport.mock.calls[1]![0].body.response_format).toEqual({ type: "json_object" });
  });

  it("429 - GatewayError rate_limited, как у шлюза", async () => {
    transport.mockImplementation(async () => ({ status: 429, json: {} }));
    await expect(generateResponse(params)).rejects.toMatchObject({ code: "rate_limited" });
    await expect(generateResponse(params)).rejects.toBeInstanceOf(GatewayError);
  });

  it("AI_PROVIDER=lovable или нет ключа - прежний шлюз", async () => {
    vi.stubEnv("AI_PROVIDER", "lovable");
    expect((await generateResponse(params)).output_text).toBe("from-lovable");
    vi.stubEnv("AI_PROVIDER", "");
    vi.stubEnv("OKI_XAI_API_KEY", "");
    expect((await generateResponse(params)).output_text).toBe("from-lovable");
    expect(transport).not.toHaveBeenCalled();
  });

  it("картинки (input_image) переходят в image_url", () => {
    const m = responsesToMessages({
      instructions: "x",
      input: [{ role: "user", content: [{ type: "input_text", text: "что тут" }, { type: "input_image", image_url: "data:image/png;base64,AA", detail: "high" }] }],
    });
    expect(m[1]).toEqual({ role: "user", content: [{ type: "text", text: "что тут" }, { type: "image_url", image_url: { url: "data:image/png;base64,AA", detail: "high" } }] });
  });
});
