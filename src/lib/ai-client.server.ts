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

export function okiXaiModel(): string {
  return process.env["OKI_XAI_MODEL"]?.trim() || OKI_XAI_DEFAULT_MODEL;
}

export type XaiUsage = { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };

export type XaiMessage = { role: "system" | "user" | "assistant"; content: string };

/** Транспорт: одна функция, в тестах подменяется моком. */
export type XaiTransport = (req: {
  body: Record<string, unknown>;
  signal?: AbortSignal | undefined;
  onSse?: ((data: string) => void) | undefined;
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

function logUsage(userId: string, kind: string, model: string, ms: number, usage: XaiUsage | undefined, ok: boolean): void {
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
const nodeTransport: XaiTransport = async ({ body, signal, onSse }) => {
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
    req.setTimeout(30_000, () => req.destroy(new Error("xai timeout")));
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
}): Promise<string> {
  if (!xaiConfigured()) throw new Error("oki ai not configured");
  await assertOkiPaid(p.userId);
  const model = okiXaiModel();
  const body: Record<string, unknown> = {
    model,
    messages: p.messages,
    ...(p.maxTokens ? { max_tokens: p.maxTokens } : {}),
    ...(p.json
      ? { response_format: { type: "json_schema", json_schema: { name: p.json.name, strict: true, schema: p.json.schema } } }
      : {}),
  };
  const started = Date.now();
  const res = await (transport ?? nodeTransport)({ body, signal: p.signal });
  const usage = (res.json as { usage?: XaiUsage } | undefined)?.usage;
  logUsage(p.userId!, p.kind, model, Date.now() - started, usage, res.status === 200);
  if (res.status !== 200) throw new Error(`oki ai http ${res.status}`);
  return textOf(res.json);
}

/** Потоковый ответ (голос): onDelta на каждый кусок текста, в конце - полный текст. */
export async function xaiChatStream(p: {
  userId: string | null | undefined;
  kind: string;
  messages: XaiMessage[];
  maxTokens?: number | undefined;
  onDelta: (delta: string, full: string) => void | Promise<void>;
}): Promise<string> {
  if (!xaiConfigured()) throw new Error("oki ai not configured");
  await assertOkiPaid(p.userId);
  const model = okiXaiModel();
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
    },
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
  logUsage(p.userId!, p.kind, model, Date.now() - started, usage, res.status === 200);
  if (res.status !== 200) throw new Error(`oki ai http ${res.status}`);
  return full;
}
