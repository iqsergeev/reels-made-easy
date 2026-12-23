/**
 * Прямая обёртка OpenAI Responses API для текстового чата OKI.
 * Включается, когда на сервере есть OPENAI_API_KEY. Значение ключа никуда не пишется: ни в лог, ни в ответ.
 *
 * Гейт: ПЕРЕД любым вызовом обёртка сама проверяет на сервере, что у человека активная платная подписка
 * (или он владелец), через assertOkiPaid - даже если вызывающий код уже проверил.
 *
 * Сеть: при OPENAI_PROXY (или общем OKI_XAI_PROXY) запрос идёт через CONNECT-релей;
 * TLS до api.openai.com сквозной, релей не видит ни ключ, ни текст.
 * В лог - только токены, время и модель, без текста и без ключей.
 */

import { assertOkiPaid } from "./ai-client.server";
import { recordAiUsage } from "./ai-usage.server";

const OPENAI_HOST = "api.openai.com";

export function openaiConfigured(): boolean {
  return Boolean(process.env["OPENAI_API_KEY"]?.trim());
}

/** Снимает префикс шлюза вида «openai/» для прямого OpenAI API. */
export function normalizeOpenAiModel(model: string): string {
  return model.trim().replace(/^openai\//i, "");
}

/** Ошибка HTTP OpenAI: статус наружу (429 - лимит, 400 - неверный запрос), без текста запроса. */
export class OpenAiHttpError extends Error {
  constructor(public status: number) {
    super(`openai http ${status}`);
    this.name = "OpenAiHttpError";
  }
}

/** Транспорт: одна функция, в тестах подменяется моком. */
export type OpenAiTransport = (req: {
  path: string;
  body: Record<string, unknown>;
  signal?: AbortSignal | undefined;
  onSse?: ((data: string) => void) | undefined;
  timeoutMs?: number | undefined;
}) => Promise<{ status: number; json?: unknown }>;

let transport: OpenAiTransport | null = null;

/** Только для тестов. */
export function __setOpenAiTestDeps(d: { transport?: OpenAiTransport | null }): void {
  if (d.transport !== undefined) transport = d.transport;
}

type OpenAiUsage = {
  input_tokens?: number;
  output_tokens?: number;
  prompt_tokens?: number;
  completion_tokens?: number;
};

function extractUsage(json: unknown): { promptTokens: number; completionTokens: number } {
  const u = (json as { usage?: OpenAiUsage } | null)?.usage;
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
  return {
    promptTokens: n(u?.input_tokens ?? u?.prompt_tokens),
    completionTokens: n(u?.output_tokens ?? u?.completion_tokens),
  };
}

function extractText(json: unknown): string {
  const r = json as {
    output_text?: string;
    output?: Array<{ content?: Array<{ type?: string; text?: string }> }>;
  } | null;
  if (typeof r?.output_text === "string" && r.output_text) return r.output_text;
  const parts =
    r?.output
      ?.flatMap((o) => o.content ?? [])
      .filter((c) => c.type === "output_text" && typeof c.text === "string")
      .map((c) => c.text!) ?? [];
  return parts.join("");
}

function logUsage(
  userId: string | null,
  kind: string,
  model: string,
  ms: number,
  usage: { promptTokens: number; completionTokens: number },
  ok: boolean,
): void {
  recordAiUsage({ kind, model, promptTokens: usage.promptTokens, completionTokens: usage.completionTokens, ok });
  console.info(
    "[oki-ai]",
    JSON.stringify({
      user: userId,
      kind,
      model,
      ms,
      ok,
      in: usage.promptTokens || null,
      out: usage.completionTokens || null,
    }),
  );
}

/** Реальный транспорт: node:https, при OPENAI_PROXY или OKI_XAI_PROXY - через CONNECT-туннель. */
const nodeTransport: OpenAiTransport = async ({ path, body, signal, onSse, timeoutMs }) => {
  const https = await import("node:https");
  const tls = await import("node:tls");
  const payload = JSON.stringify(body);
  const key = process.env["OPENAI_API_KEY"]?.trim() ?? "";
  const proxyRaw = process.env["OPENAI_PROXY"]?.trim() || process.env["OKI_XAI_PROXY"]?.trim();

  const tunnelSocket = async (): Promise<import("node:tls").TLSSocket | undefined> => {
    if (!proxyRaw) return undefined;
    const http = await import("node:http");
    const p = new URL(proxyRaw);
    const auth = p.username
      ? Buffer.from(`${decodeURIComponent(p.username)}:${decodeURIComponent(p.password)}`).toString("base64")
      : null;
    return new Promise((resolve, reject) => {
      const req = http.request({
        host: p.hostname,
        port: Number(p.port || 80),
        method: "CONNECT",
        path: `${OPENAI_HOST}:443`,
        headers: { Host: `${OPENAI_HOST}:443`, ...(auth ? { "Proxy-Authorization": `Basic ${auth}` } : {}) },
        timeout: 10_000,
      });
      req.on("connect", (res, socket) => {
        if (res.statusCode !== 200) {
          socket.destroy();
          reject(new Error(`relay ${res.statusCode}`));
          return;
        }
        resolve(tls.connect({ socket, servername: OPENAI_HOST }));
      });
      req.on("timeout", () => req.destroy(new Error("relay timeout")));
      req.on("error", reject);
      req.end();
    });
  };

  const socket = await tunnelSocket();
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        host: OPENAI_HOST,
        port: 443,
        method: "POST",
        path,
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(payload),
          Accept: onSse ? "text/event-stream" : "application/json",
        },
        ...(socket ? { createConnection: () => socket } : {}),
      },
      (res) => {
        const status = res.statusCode ?? 0;
        res.setEncoding("utf8");
        if (onSse && status === 200) {
          let buf = "";
          res.on("data", (chunk: string) => {
            buf += chunk;
            let i: number;
            while ((i = buf.indexOf("\n")) >= 0) {
              const line = buf.slice(0, i).trim();
              buf = buf.slice(i + 1);
              if (line.startsWith("data:")) onSse(line.slice(5).trim());
            }
          });
          res.on("end", () => resolve({ status }));
          res.on("error", reject);
          return;
        }
        let text = "";
        res.on("data", (c: string) => (text += c));
        res.on("end", () => {
          let json: unknown;
          try {
            json = JSON.parse(text);
          } catch {
            json = undefined;
          }
          resolve({ status, json });
        });
        res.on("error", reject);
      },
    );
    const onAbort = () => req.destroy(new Error("aborted"));
    if (signal) {
      if (signal.aborted) onAbort();
      else signal.addEventListener("abort", onAbort, { once: true });
    }
    req.setTimeout(timeoutMs ?? 80_000, () => req.destroy(new Error("openai timeout")));
    req.on("error", reject);
    req.end(payload);
  });
};

/** Один ответ модели через прямой OpenAI Responses API (с необязательной JSON-схемой и картинками). */
export async function openaiResponsesText(p: {
  model: string;
  instructions: string;
  input: string;
  images?: string[] | undefined;
  json?: { name: string; schema: Record<string, unknown> } | undefined;
  maxOutputTokens?: number | undefined;
  signal?: AbortSignal | undefined;
  timeoutMs?: number | undefined;
  userId?: string | null | undefined;
  kind?: string | undefined;
  /** OKI (текстовый чат) - только платным: по умолчанию true. */
  requirePaid?: boolean | undefined;
}): Promise<string> {
  if (!openaiConfigured()) throw new Error("openai not configured");
  if (p.requirePaid !== false) await assertOkiPaid(p.userId);
  const model = normalizeOpenAiModel(p.model);
  const body: Record<string, unknown> = {
    model,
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
    ...(model.startsWith("gpt-6") ? { reasoning: { effort: "low" } } : {}),
    ...(p.json
      ? {
          text: {
            format: { type: "json_schema", name: p.json.name, strict: true, schema: p.json.schema },
          },
        }
      : {}),
    ...(p.maxOutputTokens ? { max_output_tokens: p.maxOutputTokens } : {}),
  };
  const started = Date.now();
  const res = await (transport ?? nodeTransport)({
    path: "/v1/responses",
    body,
    signal: p.signal,
    timeoutMs: p.timeoutMs,
  });
  const usage = extractUsage(res.json);
  logUsage(p.userId ?? null, p.kind ?? "chat", model, Date.now() - started, usage, res.status === 200);
  if (res.status !== 200) throw new OpenAiHttpError(res.status);
  return extractText(res.json);
}

/** Потоковый ответ OpenAI Responses API: onDelta на каждый кусок, в конце - полный текст и учёт токенов. */
export async function openaiResponsesStream(p: {
  model: string;
  instructions: string;
  input: string;
  images?: string[] | undefined;
  json?: { name: string; schema: Record<string, unknown> } | undefined;
  maxOutputTokens?: number | undefined;
  onDelta: (delta: string, full: string) => void | Promise<void>;
  signal?: AbortSignal | undefined;
  timeoutMs?: number | undefined;
  userId?: string | null | undefined;
  kind?: string | undefined;
  requirePaid?: boolean | undefined;
}): Promise<string> {
  if (!openaiConfigured()) throw new Error("openai not configured");
  if (p.requirePaid !== false) await assertOkiPaid(p.userId);
  const model = normalizeOpenAiModel(p.model);
  const body: Record<string, unknown> = {
    model,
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
    stream: true,
    ...(model.startsWith("gpt-6") ? { reasoning: { effort: "low" } } : {}),
    ...(p.json
      ? {
          text: {
            format: { type: "json_schema", name: p.json.name, strict: true, schema: p.json.schema },
          },
        }
      : {}),
    ...(p.maxOutputTokens ? { max_output_tokens: p.maxOutputTokens } : {}),
  };
  const started = Date.now();
  let full = "";
  let completedText = "";
  let usage = { promptTokens: 0, completionTokens: 0 };
  let streamError: string | null = null;
  let chain: Promise<void> = Promise.resolve();
  const res = await (transport ?? nodeTransport)({
    path: "/v1/responses",
    body,
    signal: p.signal,
    timeoutMs: p.timeoutMs ?? 90_000,
    onSse: (data) => {
      if (!data || data === "[DONE]") return;
      try {
        const ev = JSON.parse(data) as {
          type?: string;
          delta?: string;
          response?: unknown;
          error?: { message?: string };
        };
        if (ev.type === "response.output_text.delta" && typeof ev.delta === "string" && ev.delta) {
          full += ev.delta;
          const snap = full;
          chain = chain.then(() => p.onDelta(ev.delta!, snap)).catch(() => undefined);
        } else if (ev.type === "response.completed" || ev.type === "response.incomplete") {
          const u = extractUsage(ev.response ?? ev);
          if (u.promptTokens || u.completionTokens) usage = u;
          if (!full && ev.response) completedText = extractText(ev.response);
        } else if (ev.type === "response.failed" || ev.type === "error") {
          streamError = ev.error?.message || ev.type;
        }
      } catch {
        /* битый кусок потока пропускаем */
      }
    },
  });
  await chain;
  const ok = res.status === 200 && !streamError;
  logUsage(p.userId ?? null, p.kind ?? "chat", model, Date.now() - started, usage, ok);
  if (res.status !== 200) throw new OpenAiHttpError(res.status);
  if (streamError) throw new Error(streamError);
  return full || completedText;
}
