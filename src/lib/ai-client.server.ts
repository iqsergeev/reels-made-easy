/**
 * Обёртка ИИ для OKI (чат и голосовые ответы): Grok через xAI (OpenAI-совместимый Chat Completions).
 * Включается, когда на сервере есть OKI_XAI_API_KEY. Значение ключа никуда не пишется: ни в лог, ни в ответ.
 *
 * Гейт: ПЕРЕД любым вызовом обёртка сама проверяет на сервере, что у человека активная платная подписка
 * (или он владелец), - даже если вызывающий код уже проверил. Без подписки - OkiNotPaidError, вызова нет.
 *
 * Сеть: из РФ api.x.ai недоступен, поэтому при OKI_XAI_PROXY (http://user:token@host:port) запрос идёт
 * через CONNECT-релей; TLS до api.x.ai сквозной, релей не видит ни ключ, ни текст.
 * В лог - только токены, время и модель, без текста и без ключей.
 */

import { recordAiUsage } from "./ai-usage.server";

export const OKI_XAI_DEFAULT_MODEL = "grok-4.20-0309-non-reasoning";
const XAI_HOST = "api.x.ai";
const PAID_CACHE_MS = 60_000;

export class OkiNotPaidError extends Error {
  constructor() {
    super("oki: no active paid subscription");
    this.name = "OkiNotPaidError";
  }
}

export function xaiConfigured(): boolean {
  return Boolean(process.env["OKI_XAI_API_KEY"]?.trim());
}

export type AiProvider = "xai" | "lovable";

/**
 * Единый выключатель провайдера ИИ для всего сайта: AI_PROVIDER=xai|lovable.
 * По умолчанию xai, если на сервере есть OKI_XAI_API_KEY, иначе lovable (шлюз Lovable, как раньше).
 */
export function aiProvider(): AiProvider {
  const raw = process.env["AI_PROVIDER"]?.trim().toLowerCase();
  if (raw === "lovable") return "lovable";
  if (raw === "xai") return xaiConfigured() ? "xai" : "lovable";
  return xaiConfigured() ? "xai" : "lovable";
}

/** Идёт ли текст через Grok (xAI). */
export function useXai(): boolean {
  return aiProvider() === "xai";
}

export function okiXaiModel(): string {
  return process.env["OKI_XAI_MODEL"]?.trim() || OKI_XAI_DEFAULT_MODEL;
}

export type XaiUsage = { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };

export type XaiContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string; detail?: string } };
export type XaiMessage = { role: "system" | "user" | "assistant"; content: string | XaiContentPart[] };

/** Ошибка HTTP провайдера: статус наружу (429 - лимит), без текста запроса. */
export class XaiHttpError extends Error {
  constructor(public status: number) {
    super(`ai http ${status}`);
    this.name = "XaiHttpError";
  }
}

/** Транспорт: одна функция, в тестах подменяется моком. */
export type XaiTransport = (req: {
  body: Record<string, unknown>;
  signal?: AbortSignal | undefined;
  onSse?: ((data: string) => void) | undefined;
  timeoutMs?: number | undefined;
}) => Promise<{ status: number; json?: unknown }>;

type PaidCheck = (userId: string) => Promise<boolean>;

const realPaidCheck: PaidCheck = async (userId) => {
  const { loadUnpackPaid } = await import("./unpack.server");
  if (await loadUnpackPaid(userId)) return true;
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { loadUserFeatures } = await import("./user-features");
    return (await loadUserFeatures(supabaseAdmin, userId)).admin;
  } catch {
    return false;
  }
};

let transport: XaiTransport | null = null;
let paidCheck: PaidCheck = realPaidCheck;
const paidCache = new Map<string, { ok: boolean; at: number }>();

/** Только для тестов. */
export function __setXaiTestDeps(d: { transport?: XaiTransport | null; paidCheck?: PaidCheck | null }): void {
  if (d.transport !== undefined) transport = d.transport;
  if (d.paidCheck !== undefined) paidCheck = d.paidCheck ?? realPaidCheck;
  paidCache.clear();
}

/** Серверная проверка подписки перед вызовом (кеш 60 с, только положительный результат). */
export async function assertOkiPaid(userId: string | null | undefined): Promise<void> {
  if (!userId) throw new OkiNotPaidError();
  const hit = paidCache.get(userId);
  if (hit && hit.ok && Date.now() - hit.at < PAID_CACHE_MS) return;
  const ok = await paidCheck(userId);
  if (!ok) {
    paidCache.delete(userId);
    throw new OkiNotPaidError();
  }
  paidCache.set(userId, { ok: true, at: Date.now() });
}

function logUsage(userId: string | null, kind: string, model: string, ms: number, usage: XaiUsage | undefined, ok: boolean): void {
  // Те же цифры - в сбор расхода текущего запроса (списание кредитов, ai-usage.server.ts).
  recordAiUsage({ kind, model, promptTokens: usage?.prompt_tokens ?? 0, completionTokens: usage?.completion_tokens ?? 0, ok });
  console.info(
    "[oki-ai]",
    JSON.stringify({
      user: userId,
      kind,
      model,
      ms,
      ok,
      in: usage?.prompt_tokens ?? null,
      out: usage?.completion_tokens ?? null,
    }),
  );
}

/** Реальный транспорт: node:https, при OKI_XAI_PROXY - через CONNECT-туннель. */
const nodeTransport: XaiTransport = async ({ body, signal, onSse, timeoutMs }) => {
  const https = await import("node:https");
  const tls = await import("node:tls");
  const payload = JSON.stringify(body);
  const key = process.env["OKI_XAI_API_KEY"]?.trim() ?? "";
  const proxyRaw = process.env["OKI_XAI_PROXY"]?.trim();

  const tunnelSocket = async (): Promise<import("node:tls").TLSSocket | undefined> => {
    if (!proxyRaw) return undefined;
    const http = await import("node:http");
    const p = new URL(proxyRaw);
    const auth = p.username ? Buffer.from(`${decodeURIComponent(p.username)}:${decodeURIComponent(p.password)}`).toString("base64") : null;
    return new Promise((resolve, reject) => {
      const req = http.request({
        host: p.hostname,
        port: Number(p.port || 80),
        method: "CONNECT",
        path: `${XAI_HOST}:443`,
        headers: { Host: `${XAI_HOST}:443`, ...(auth ? { "Proxy-Authorization": `Basic ${auth}` } : {}) },
        timeout: 10_000,
      });
      req.on("connect", (res, socket) => {
        if (res.statusCode !== 200) {
          socket.destroy();
          reject(new Error(`relay ${res.statusCode}`));
          return;
        }
        resolve(tls.connect({ socket, servername: XAI_HOST }));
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
        host: XAI_HOST,
        port: 443,
        method: "POST",
        path: "/v1/chat/completions",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(payload),
          Accept: onSse ? "text/event-stream" : "application/json",
        },
        // Без agent: с agent:false Node создаёт свой агент и игнорирует createConnection - запрос ушёл бы мимо релея.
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
    req.setTimeout(timeoutMs ?? 30_000, () => req.destroy(new Error("xai timeout")));
    req.on("error", reject);
    req.end(payload);
  });
};

function textOf(json: unknown): string {
  const r = json as { choices?: Array<{ message?: { content?: string | null } }> };
  return r?.choices?.[0]?.message?.content ?? "";
}

/** Один ответ модели (с необязательной JSON-схемой). Бросает ошибку - вызывающий подставляет заглушку. */
export async function xaiChatText(p: {
  userId: string | null | undefined;
  kind: string;
  messages: XaiMessage[];
  json?: { name: string; schema: Record<string, unknown> } | undefined;
  maxTokens?: number | undefined;
  signal?: AbortSignal | undefined;
  timeoutMs?: number | undefined;
  /** OKI (чат/голос) - только платным: по умолчанию true. Остальные функции сайта передают false и держат свои правила доступа. */
  requirePaid?: boolean | undefined;
  /** Своя модель (например, «Разбор аккаунта»); по умолчанию - модель OKI. */
  model?: string | undefined;
}): Promise<string> {
  if (!xaiConfigured()) throw new Error("ai not configured");
  if (p.requirePaid !== false) await assertOkiPaid(p.userId);
  const model = p.model?.trim() || okiXaiModel();
  const send = async (responseFormat: Record<string, unknown> | null, messages: XaiMessage[]) => {
    const body: Record<string, unknown> = {
      model,
      messages,
      ...(p.maxTokens ? { max_tokens: p.maxTokens } : {}),
      ...(responseFormat ? { response_format: responseFormat } : {}),
    };
    const started = Date.now();
    const res = await (transport ?? nodeTransport)({ body, signal: p.signal, timeoutMs: p.timeoutMs });
    const usage = (res.json as { usage?: XaiUsage } | undefined)?.usage;
    logUsage(p.userId ?? null, p.kind, model, Date.now() - started, usage, res.status === 200);
    return res;
  };
  let res = await send(
    p.json ? { type: "json_schema", json_schema: { name: p.json.name, strict: true, schema: p.json.schema } } : null,
    p.messages,
  );
  // Схему с неподдерживаемыми ключами модель может отклонить (400): повтор в режиме JSON со схемой в инструкции.
  if (res.status === 400 && p.json) {
    const hint: XaiMessage = {
      role: "system",
      content: `Ответь только JSON-объектом без пояснений, строго по этой JSON-схеме:\n${JSON.stringify(p.json.schema)}`,
    };
    res = await send({ type: "json_object" }, [...p.messages, hint]);
  }
  if (res.status !== 200) throw new XaiHttpError(res.status);
  return textOf(res.json);
}

/** Потоковый ответ (голос): onDelta на каждый кусок текста, в конце - полный текст. */
export async function xaiChatStream(p: {
  userId: string | null | undefined;
  kind: string;
  messages: XaiMessage[];
  json?: { name: string; schema: Record<string, unknown> } | undefined;
  maxTokens?: number | undefined;
  onDelta: (delta: string, full: string) => void | Promise<void>;
  requirePaid?: boolean | undefined;
  /** Своя модель (например, «Разбор аккаунта»); по умолчанию - модель OKI. */
  model?: string | undefined;
  timeoutMs?: number | undefined;
  /** Общий предел времени на весь поток (таймаут сокета - только на простой между данными). */
  signal?: AbortSignal | undefined;
}): Promise<string> {
  if (!xaiConfigured()) throw new Error("ai not configured");
  if (p.requirePaid !== false) await assertOkiPaid(p.userId);
  const model = p.model?.trim() || okiXaiModel();
  const started = Date.now();
  let full = "";
  let usage: XaiUsage | undefined;
  let chain: Promise<void> = Promise.resolve();
  const res = await (transport ?? nodeTransport)({
    body: {
      model,
      messages: p.messages,
      stream: true,
      stream_options: { include_usage: true },
      ...(p.maxTokens ? { max_tokens: p.maxTokens } : {}),
      ...(p.json ? { response_format: { type: "json_schema", json_schema: { name: p.json.name, strict: true, schema: p.json.schema } } } : {}),
    },
    timeoutMs: p.timeoutMs,
    signal: p.signal,
    onSse: (data) => {
      if (data === "[DONE]") return;
      try {
        const ev = JSON.parse(data) as { choices?: Array<{ delta?: { content?: string } }>; usage?: XaiUsage };
        if (ev.usage) usage = ev.usage;
        const delta = ev.choices?.[0]?.delta?.content;
        if (delta) {
          full += delta;
          const snapshot = full;
          chain = chain.then(() => p.onDelta(delta, snapshot)).catch(() => undefined);
        }
      } catch {
        /* битый кусок потока пропускаем */
      }
    },
  });
  await chain;
  logUsage(p.userId ?? null, p.kind, model, Date.now() - started, usage, res.status === 200);
  if (res.status !== 200) throw new XaiHttpError(res.status);
  return full;
}


/** Сообщение для вызова модели с инструментами (гайд OKI «С чего начать»). */
export type XaiToolMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: XaiToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

export type XaiToolCall = {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
};

export type XaiToolDef = {
  type: "function";
  function: { name: string; description: string; parameters: Record<string, unknown> };
};

/**
 * Один шаг модели с вызовом инструментов (function calling).
 * По умолчанию requirePaid = false, если вызывающая сторона уже проверила кредиты через okiCreditsGate
 * (чтобы новые пользователи в демо со 100 кредитами тоже могли проходить гайд).
 */
export async function xaiChatTools(p: {
  userId: string;
  kind: string;
  messages: XaiToolMessage[];
  tools: XaiToolDef[];
  maxTokens?: number | undefined;
  timeoutMs?: number | undefined;
  requirePaid?: boolean | undefined;
}): Promise<{ text: string; toolCalls: XaiToolCall[] }> {
  if (!xaiConfigured()) throw new Error("ai not configured");
  if (p.requirePaid) await assertOkiPaid(p.userId);
  const model = okiXaiModel();
  const body: Record<string, unknown> = {
    model,
    messages: p.messages,
    tools: p.tools,
    tool_choice: "auto",
    ...(p.maxTokens ? { max_tokens: p.maxTokens } : {}),
  };
  const started = Date.now();
  const res = await (transport ?? nodeTransport)({ body, timeoutMs: p.timeoutMs });
  const usage = (res.json as { usage?: XaiUsage } | undefined)?.usage;
  logUsage(p.userId, p.kind, model, Date.now() - started, usage, res.status === 200);
  if (res.status !== 200) throw new XaiHttpError(res.status);
  const msg = (
    res.json as { choices?: Array<{ message?: { content?: string | null; tool_calls?: XaiToolCall[] } }> } | undefined
  )?.choices?.[0]?.message;
  return {
    text: msg?.content ?? "",
    toolCalls: Array.isArray(msg?.tool_calls) ? msg.tool_calls : [],
  };
}
