/**
 * Единый вызов модели ИИ для «Чата»: сам выбирает Responses API (OpenAI) или Chat Completions (Gemini)
 * по описанию модели из ai-models.ts. Необязательная JSON-схема ответа.
 */
import type { GatewayCall } from "./ai-models";
import { recordAiUsage } from "./ai-usage.server";

/** Токены из ответа шлюза (Chat Completions или Responses API); нет - нули. */
function gatewayUsage(res: unknown): { promptTokens: number; completionTokens: number } {
  const u = (res as { usage?: Record<string, unknown> } | null)?.usage ?? {};
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
  return { promptTokens: n(u["prompt_tokens"] ?? u["input_tokens"]), completionTokens: n(u["completion_tokens"] ?? u["output_tokens"]) };
}

/** Некоторые модели оборачивают JSON в ```json ... ```. */
export function stripJsonFence(text: string): string {
  const t = text.trim();
  const m = t.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return m ? m[1]! : t;
}

type JsonSchema = { name: string; schema: Record<string, unknown> };

function textFromResponses(res: unknown): string {
  const r = res as {
    output_text?: string;
    output?: Array<{ content?: Array<{ type: string; text?: string }> }>;
  };
  return (
    r.output_text ??
    r.output?.flatMap((o) => o.content ?? []).find((c) => c.type === "output_text")?.text ??
    ""
  );
}

function textFromChat(res: unknown): string {
  const r = res as {
    choices?: Array<{
      message?: { content?: string | Array<{ type?: string; text?: string }> | null };
    }>;
  };
  const c = r.choices?.[0]?.message?.content;
  if (typeof c === "string") return c;
  if (Array.isArray(c)) return c.map((p) => p.text ?? "").join("");
  return "";
}

/** Сообщение человека: строка или текст с картинками (формат Chat Completions). */
function userParts(
  text: string,
  images?: string[],
): string | Array<{ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }> {
  if (!images?.length) return text;
  return [{ type: "text", text }, ...images.map((url) => ({ type: "image_url" as const, image_url: { url } }))];
}

/** Текст ответа модели. Бросает ошибку при сбое - вызывающий сам решает, чем заменить. */
export async function callAiModelText(p: {
  call: GatewayCall;
  instructions: string;
  input: string;
  /** Картинки (data-URL) к вопросу: уходят в модель настоящим изображением, а не текстом. */
  images?: string[];
  json?: JsonSchema;
  maxOutputTokens?: number;
  signal?: AbortSignal;
  /** Предел ожидания ответа модели (долгие ответы, например контент-план на 30 роликов). */
  timeoutMs?: number;
  /** Чей запрос: при ключе OKI_XAI_API_KEY обёртка сама проверяет платную подписку перед вызовом. */
  userId?: string | null | undefined;
  /** Метка для лога токенов (без текста). */
  kind?: string;
  /** Текстовый чат OKI: при наличии OPENAI_API_KEY идёт напрямую в OpenAI Responses API вместо xAI. */
  preferOpenAi?: boolean;
  /** false - вызывающий уже пропустил человека через свой гейт (текстовый чат OKI открыт демо-доступу). */
  requirePaid?: boolean | undefined;
}): Promise<string> {
  const ai = await import("./ai-client.server");
  if (p.preferOpenAi) {
    const openai = await import("./openai-client.server");
    if (openai.openaiConfigured()) {
      try {
        const text = await openai.openaiResponsesText({
          model: p.call.model,
          instructions: p.instructions,
          input: p.input,
          images: p.images,
          json: p.json,
          maxOutputTokens: p.maxOutputTokens,
          signal: p.signal,
          ...(p.timeoutMs ? { timeoutMs: p.timeoutMs } : {}),
          userId: p.userId,
          kind: p.kind ?? "chat",
          ...(p.requirePaid === false ? { requirePaid: false } : {}),
        });
        return p.json ? stripJsonFence(text) : text;
      } catch (err) {
        const isNotPaid = err instanceof ai.OkiNotPaidError;
        const isAbort = err instanceof Error && err.name === "AbortError";
        const isClient4xx =
          err instanceof openai.OpenAiHttpError &&
          err.status >= 400 &&
          err.status < 500 &&
          err.status !== 401 &&
          err.status !== 403 &&
          err.status !== 429;
        if (isNotPaid || isAbort || isClient4xx || !ai.useXai()) {
          throw err;
        }
        console.warn("[oki-ai] openai fallback to xai", err instanceof Error ? err.message : "error");
      }
    }
  }
  if (ai.useXai()) {
    const text = await ai.xaiChatText({
      userId: p.userId,
      kind: p.kind ?? "chat",
      messages: [
        { role: "system", content: p.instructions },
        { role: "user", content: userParts(p.input, p.images) },
      ],
      json: p.json,
      maxTokens: p.maxOutputTokens,
      signal: p.signal,
      ...(p.timeoutMs ? { timeoutMs: p.timeoutMs } : {}),
      ...(p.requirePaid === false ? { requirePaid: false } : {}),
    });
    return p.json ? stripJsonFence(text) : text;
  }
  const gw = await import("@lovable.dev/ai-gateway");
  const options = p.signal ? { signal: p.signal } : undefined;
  if (p.call.surface === "chat") {
    const payload = {
      model: p.call.model,
      messages: [
        { role: "system", content: p.instructions },
        { role: "user", content: userParts(p.input, p.images) },
      ],
      ...(p.json
        ? {
            response_format: {
              type: "json_schema",
              json_schema: { name: p.json.name, strict: true, schema: p.json.schema },
            },
          }
        : {}),
      ...(p.maxOutputTokens ? { max_tokens: p.maxOutputTokens } : {}),
    };
    const res = await gw.generateChatCompletion(payload as never, options as never);
    recordAiUsage({ kind: p.kind ?? "chat", model: p.call.model, ...gatewayUsage(res), ok: true });
    const text = textFromChat(res);
    return p.json ? stripJsonFence(text) : text;
  }
  const payload = {
    model: p.call.model,
    instructions: p.instructions,
    input: p.images?.length
      ? [
          {
            role: "user",
            content: [
              { type: "input_text", text: p.input },
              ...p.images.map((url) => ({ type: "input_image", image_url: url })),
            ],
          },
        ]
      : p.input,
    ...(p.json
      ? {
          text: {
            format: { type: "json_schema", name: p.json.name, strict: true, schema: p.json.schema },
          },
        }
      : {}),
    ...(p.maxOutputTokens ? { max_output_tokens: p.maxOutputTokens } : {}),
  };
  const res = await gw.generateResponse(payload as never, options as never);
  recordAiUsage({ kind: p.kind ?? "chat", model: p.call.model, ...gatewayUsage(res), ok: true });
  const text = textFromResponses(res);
  return p.json ? stripJsonFence(text) : text;
}

/** Потоковый вызов модели ИИ для «Чата»: отдаёт дельты по мере генерации и возвращает полный текст. */
export async function callAiModelTextStream(p: {
  call: GatewayCall;
  instructions: string;
  input: string;
  images?: string[];
  json?: JsonSchema;
  maxOutputTokens?: number;
  signal?: AbortSignal;
  timeoutMs?: number;
  userId?: string | null | undefined;
  kind?: string;
  preferOpenAi?: boolean;
  requirePaid?: boolean | undefined;
  onDelta: (delta: string) => void | Promise<void>;
}): Promise<string> {
  const ai = await import("./ai-client.server");
  let gotAnyDelta = false;
  const wrappedOnDelta = (delta: string) => {
    gotAnyDelta = true;
    return p.onDelta(delta);
  };
  if (p.preferOpenAi) {
    const openai = await import("./openai-client.server");
    if (openai.openaiConfigured()) {
      try {
        const text = await openai.openaiResponsesStream({
          model: p.call.model,
          instructions: p.instructions,
          input: p.input,
          images: p.images,
          json: p.json,
          maxOutputTokens: p.maxOutputTokens,
          signal: p.signal,
          timeoutMs: p.timeoutMs ?? 90_000,
          userId: p.userId,
          kind: p.kind ?? "chat",
          onDelta: (delta) => wrappedOnDelta(delta),
          ...(p.requirePaid === false ? { requirePaid: false } : {}),
        });
        return p.json ? stripJsonFence(text) : text;
      } catch (err) {
        const isNotPaid = err instanceof ai.OkiNotPaidError;
        const isAbort = err instanceof Error && err.name === "AbortError";
        const isClient4xx =
          err instanceof openai.OpenAiHttpError &&
          err.status >= 400 &&
          err.status < 500 &&
          err.status !== 401 &&
          err.status !== 403 &&
          err.status !== 429;
        // Если уже начали отдавать дельты, на запасного провайдера не прыгаем, чтобы не смешать два ответа.
        if (gotAnyDelta || isNotPaid || isAbort || isClient4xx || !ai.useXai()) {
          throw err;
        }
        console.warn("[oki-ai] openai stream fallback to xai", err instanceof Error ? err.message : "error");
      }
    }
  }
  if (ai.useXai()) {
    const text = await ai.xaiChatStream({
      userId: p.userId,
      kind: p.kind ?? "chat",
      messages: [
        { role: "system", content: p.instructions },
        { role: "user", content: userParts(p.input, p.images) },
      ],
      json: p.json,
      maxTokens: p.maxOutputTokens,
      signal: p.signal,
      timeoutMs: p.timeoutMs ?? 90_000,
      onDelta: (delta) => wrappedOnDelta(delta),
      ...(p.requirePaid === false ? { requirePaid: false } : {}),
    });
    return p.json ? stripJsonFence(text) : text;
  }
  const text = await callAiModelText(p);
  if (text) await wrappedOnDelta(text);
  return text;
}
