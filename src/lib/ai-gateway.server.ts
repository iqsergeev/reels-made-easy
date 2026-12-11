/**
 * Общий слой ИИ для всего сайта (вместо прямого импорта @lovable.dev/ai-gateway).
 * Те же функции и та же форма ответа (output_text / output), поэтому вызывающий код не меняется.
 *
 * Провайдер выбирает aiProvider() (ai-client.server.ts): AI_PROVIDER=xai|lovable, по умолчанию xai при OKI_XAI_API_KEY.
 * - xai: текст идёт в Grok (OKI_XAI_MODEL или grok-4.20-0309-non-reasoning), JSON-схема сохраняется (json_schema, при
 *   отказе - json_object со схемой в инструкции). Модель из запроса (openai/..., google/...) игнорируется.
 * - lovable: всё как раньше, через шлюз Lovable.
 *
 * Доступ здесь НЕ проверяется: каждая функция сайта держит свои правила (OKI - только платным, Распаковка - бесплатно).
 * В лог - токены и время на вызов, без текста и ключей.
 */
import { useXai, xaiChatStream, xaiChatText, XaiHttpError, type XaiContentPart, type XaiMessage } from "./ai-client.server";

/** Совместим по полю code с ошибкой шлюза: profile-scan проверяет code === "rate_limited". */
export class GatewayError extends Error {
  constructor(
    message: string,
    public code: string,
    public status?: number,
  ) {
    super(message);
    this.name = "GatewayError";
  }
}

type AnyParams = Record<string, unknown>;
type RequestOptions = { signal?: AbortSignal } | undefined;

export type ResponsesResult = {
  output_text: string;
  output: Array<{ type: "message"; role: "assistant"; content: Array<{ type: "output_text"; text: string }> }>;
};

function toResult(text: string): ResponsesResult {
  return { output_text: text, output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text }] }] };
}

function partsFrom(content: unknown): string | XaiContentPart[] {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  const parts: XaiContentPart[] = [];
  for (const c of content as Array<Record<string, unknown>>) {
    const t = c?.["type"];
    if ((t === "input_text" || t === "text" || t === "output_text") && typeof c["text"] === "string") parts.push({ type: "text", text: c["text"] });
    else if (t === "input_image") {
      const url = typeof c["image_url"] === "string" ? c["image_url"] : (c["image_url"] as { url?: string } | undefined)?.url;
      if (url) parts.push({ type: "image_url", image_url: { url, ...(typeof c["detail"] === "string" ? { detail: c["detail"] } : {}) } });
    } else if (t === "image_url") {
      const url = (c["image_url"] as { url?: string } | undefined)?.url;
      if (url) parts.push({ type: "image_url", image_url: { url } });
    }
  }
  return parts;
}

/** Responses API (instructions + input строкой или списком сообщений) -> сообщения Chat Completions. */
export function responsesToMessages(params: AnyParams): XaiMessage[] {
  const messages: XaiMessage[] = [];
  if (typeof params["instructions"] === "string" && params["instructions"]) messages.push({ role: "system", content: params["instructions"] });
  const input = params["input"];
  if (typeof input === "string") messages.push({ role: "user", content: input });
  else if (Array.isArray(input)) {
    for (const m of input as Array<Record<string, unknown>>) {
      const role = m?.["role"] === "system" || m?.["role"] === "developer" ? "system" : m?.["role"] === "assistant" ? "assistant" : "user";
      if ("content" in (m ?? {})) messages.push({ role, content: partsFrom(m["content"]) });
      else if (m?.["type"] === "input_text" || m?.["type"] === "input_image") messages.push({ role: "user", content: partsFrom([m]) });
    }
  }
  return messages;
}

function jsonFormat(params: AnyParams): { name: string; schema: Record<string, unknown> } | undefined {
  const f = (params["text"] as { format?: { type?: string; name?: string; schema?: Record<string, unknown> } } | undefined)?.format;
  if (f?.type === "json_schema" && f.schema) return { name: f.name || "result", schema: f.schema };
  return undefined;
}

function chatJsonFormat(params: AnyParams): { name: string; schema: Record<string, unknown> } | undefined {
  const rf = params["response_format"] as { type?: string; json_schema?: { name?: string; schema?: Record<string, unknown> } } | undefined;
  if (rf?.type === "json_schema" && rf.json_schema?.schema) return { name: rf.json_schema.name || "result", schema: rf.json_schema.schema };
  return undefined;
}

function kindOf(params: AnyParams, fallback: string): string {
  const f = jsonFormat(params) ?? chatJsonFormat(params);
  return f ? `gw:${f.name}`.slice(0, 60) : fallback;
}

function rethrow(e: unknown): never {
  if (e instanceof XaiHttpError) {
    if (e.status === 429) throw new GatewayError("rate limited", "rate_limited", 429);
    throw new GatewayError(e.message, "upstream_error", e.status);
  }
  throw e;
}

async function lovable() {
  return import("@lovable.dev/ai-gateway");
}

export async function generateResponse(params: AnyParams, options?: RequestOptions): Promise<ResponsesResult> {
  if (!useXai()) return (await lovable()).generateResponse(params as never, options as never) as unknown as Promise<ResponsesResult>;
  try {
    const max = params["max_output_tokens"];
    const text = await xaiChatText({
      userId: null,
      kind: kindOf(params, "gw:text"),
      messages: responsesToMessages(params),
      json: jsonFormat(params),
      maxTokens: typeof max === "number" ? max : undefined,
      signal: options?.signal,
      timeoutMs: 120_000,
      requirePaid: false,
    });
    return toResult(text);
  } catch (e) {
    rethrow(e);
  }
}

/** Поток Responses API: отдаём события response.output_text.delta, как шлюз. */
export async function streamResponse(params: AnyParams, options?: RequestOptions): Promise<AsyncIterable<{ type: string; delta?: string }>> {
  if (!useXai()) return (await lovable()).streamResponse(params as never, options as never) as unknown as AsyncIterable<{ type: string; delta?: string }>;
  const max = params["max_output_tokens"];
  const deltas: string[] = [];
  try {
    await xaiChatStream({
      userId: null,
      kind: "gw:stream",
      messages: responsesToMessages(params),
      maxTokens: typeof max === "number" ? max : undefined,
      onDelta: (d) => {
        deltas.push(d);
      },
      requirePaid: false,
    });
  } catch (e) {
    rethrow(e);
  }
  return (async function* () {
    for (const d of deltas) yield { type: "response.output_text.delta", delta: d };
  })();
}

/** Chat Completions (модели Gemini из выбора в чате) -> Grok. */
export async function generateChatCompletion(params: AnyParams, options?: RequestOptions): Promise<unknown> {
  if (!useXai()) return (await lovable()).generateChatCompletion(params as never, options as never);
  try {
    const msgs = (Array.isArray(params["messages"]) ? params["messages"] : []) as Array<{ role?: string; content?: unknown }>;
    const max = params["max_tokens"];
    const text = await xaiChatText({
      userId: null,
      kind: kindOf(params, "gw:chat"),
      messages: msgs.map((m) => ({
        role: m.role === "system" || m.role === "developer" ? "system" : m.role === "assistant" ? "assistant" : "user",
        content: partsFrom(m.content),
      })),
      json: chatJsonFormat(params),
      maxTokens: typeof max === "number" ? max : undefined,
      signal: options?.signal,
      timeoutMs: 120_000,
      requirePaid: false,
    });
    return { choices: [{ message: { role: "assistant", content: text } }] };
  } catch (e) {
    rethrow(e);
  }
}

/** Распознавание речи: у Grok в Chat Completions его нет - остаётся на шлюзе Lovable (без ключа - ошибка, как сейчас). */
export async function transcribeAudio(...args: unknown[]): Promise<unknown> {
  const gw = (await lovable()) as unknown as { transcribeAudio: (...a: unknown[]) => Promise<unknown> };
  return gw.transcribeAudio(...args);
}
