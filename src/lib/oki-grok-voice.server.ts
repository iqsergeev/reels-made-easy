/**
 * Голос OKI по умолчанию (1.417): мужской голос leo, озвучка через xAI (POST /v1/tts), чуть быстрее обычного.
 * Только на сервере и только платным (или владельцу): проверку делает assertOkiPaid перед каждым вызовом.
 * Ключ - тот же OKI_XAI_API_KEY; из РФ запрос идёт через тот же CONNECT-релей OKI_XAI_PROXY, что и чат OKI:
 * TLS до api.x.ai сквозной, релей не видит ни ключ, ни текст и ключ у себя не хранит.
 * Любая ошибка, отказ или долгий ответ - null, вызывающий уходит на прежнюю цепочку (клон, свой сервер, облачный голос).
 * Ключ и токен релея не логируем. Настройки: OKI_GROK_TTS (off - выключить), OKI_GROK_TTS_VOICE, OKI_GROK_TTS_SPEED,
 * OKI_GROK_TTS_TIMEOUT_MS.
 */
import { createBreaker } from "./oki-local-voice";

export const OKI_GROK_DEFAULT_VOICE = "leo";
export const OKI_GROK_DEFAULT_SPEED = 1.12;
export const OKI_GROK_TIMEOUT_MS = 15_000;
const ALLOWED_VOICES = new Set(["leo", "rex", "sal", "eve", "ara"]);
const XAI_HOST = "api.x.ai";

export type GrokVoiceConfig = { voice: string; speed: number; timeoutMs: number };

export type GrokTtsTransport = (req: {
  body: Record<string, unknown>;
  timeoutMs: number;
}) => Promise<{ status: number; type: string; bytes: Uint8Array<ArrayBuffer> }>;

function readEnv(name: string): string | undefined {
  const v = typeof process !== "undefined" ? process.env?.[name] : undefined;
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}

export function grokVoiceConfigFrom(env: {
  enabled?: string | undefined;
  key?: string | undefined;
  voice?: string | undefined;
  speed?: string | undefined;
  timeout?: string | undefined;
}): GrokVoiceConfig | null {
  const enabled = (env.enabled ?? "").trim().toLowerCase();
  if (enabled === "off" || enabled === "0" || enabled === "false") return null;
  if (!(env.key ?? "").trim()) return null;
  const voice = (env.voice ?? "").trim().toLowerCase();
  const s = Number(env.speed);
  const t = Number(env.timeout);
  return {
    voice: ALLOWED_VOICES.has(voice) ? voice : OKI_GROK_DEFAULT_VOICE,
    speed: Number.isFinite(s) && s >= 0.7 && s <= 1.5 ? s : OKI_GROK_DEFAULT_SPEED,
    timeoutMs: Number.isFinite(t) && t >= 2000 && t <= 60_000 ? Math.round(t) : OKI_GROK_TIMEOUT_MS,
  };
}

export function loadGrokVoiceConfig(): GrokVoiceConfig | null {
  return grokVoiceConfigFrom({
    enabled: readEnv("OKI_GROK_TTS"),
    key: readEnv("OKI_XAI_API_KEY"),
    voice: readEnv("OKI_GROK_TTS_VOICE"),
    speed: readEnv("OKI_GROK_TTS_SPEED"),
    timeout: readEnv("OKI_GROK_TTS_TIMEOUT_MS"),
  });
}

/** После 3 сбоев подряд xAI пропускается на минуту - сразу прежняя цепочка без ожидания. */
export const grokBreaker = createBreaker();

/**
 * Потоковый WAV приходит с размерами 0xFFFFFFFF в заголовке. Весь ответ уже в памяти - ставим точные размеры,
 * чтобы длительность и перемотка в браузере (особенно Safari) были верными.
 */
export function fixWavSizes(bytes: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> {
  if (bytes.byteLength < 44) return bytes;
  const tag = (o: number) => String.fromCharCode(bytes[o]!, bytes[o + 1]!, bytes[o + 2]!, bytes[o + 3]!);
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") return bytes;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let off = 12;
  while (off + 8 <= bytes.byteLength) {
    const id = tag(off);
    const size = view.getUint32(off + 4, true);
    if (id === "data") {
      const real = bytes.byteLength - off - 8;
      if (size !== real) view.setUint32(off + 4, real, true);
      view.setUint32(4, bytes.byteLength - 8, true);
      return bytes;
    }
    if (size > bytes.byteLength) return bytes;
    off += 8 + size + (size % 2);
  }
  return bytes;
}

/** Реальный транспорт: node:https, при OKI_XAI_PROXY - через CONNECT-релей. Весь ответ держим не дольше timeoutMs. */
const nodeTransport: GrokTtsTransport = async ({ body, timeoutMs }) => {
  const https = await import("node:https");
  const tls = await import("node:tls");
  const payload = JSON.stringify(body);
  const key = process.env["OKI_XAI_API_KEY"]?.trim() ?? "";
  const proxyRaw = process.env["OKI_XAI_PROXY"]?.trim();
  const deadline = Date.now() + timeoutMs;

  const tunnelSocket = async (): Promise<import("node:tls").TLSSocket | undefined> => {
    if (!proxyRaw) return undefined;
    const http = await import("node:http");
    const p = new URL(proxyRaw);
    const auth = p.username ? Buffer.from(decodeURIComponent(p.username) + ":" + decodeURIComponent(p.password)).toString("base64") : null;
    return new Promise((resolve, reject) => {
      const req = http.request({
        host: p.hostname,
        port: Number(p.port || 80),
        method: "CONNECT",
        path: XAI_HOST + ":443",
        headers: { Host: XAI_HOST + ":443", ...(auth ? { "Proxy-Authorization": "Basic " + auth } : {}) },
        timeout: Math.min(5000, timeoutMs),
      });
      req.on("connect", (res, socket) => {
        if (res.statusCode !== 200) {
          socket.destroy();
          reject(new Error("relay " + res.statusCode));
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
        path: "/v1/tts",
        headers: {
          Authorization: "Bearer " + key,
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(payload),
          Accept: "audio/wav",
        },
        ...(socket ? { createConnection: () => socket } : {}),
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => {
          clearTimeout(timer);
          const all = Buffer.concat(chunks);
          const bytes = new Uint8Array(all.byteLength);
          bytes.set(all);
          resolve({ status: res.statusCode ?? 0, type: String(res.headers["content-type"] ?? ""), bytes });
        });
        res.on("error", reject);
      },
    );
    const timer = setTimeout(() => req.destroy(new Error("xai tts timeout")), Math.max(1, deadline - Date.now()));
    req.on("error", (e) => {
      clearTimeout(timer);
      socket?.destroy();
      reject(e);
    });
    req.end(payload);
  });
};

let testTransport: GrokTtsTransport | null = null;

/** Только для тестов. */
export function __setGrokTtsTransport(t: GrokTtsTransport | null): void {
  testTransport = t;
}

export type GrokSpeech = { bytes: Uint8Array<ArrayBuffer>; type: string };

/** Озвучка голосом leo. null - уйти на прежнюю цепочку. Текст режет вызывающий (OKI_TTS_TEXT_MAX). */
export async function grokSpeech(
  cfg: GrokVoiceConfig,
  text: string,
  opts: { transport?: GrokTtsTransport; language?: "ru" | "en" } = {},
): Promise<GrokSpeech | null> {
  const t = text.trim();
  if (!t) return null;
  const send = opts.transport ?? testTransport ?? nodeTransport;
  try {
    const res = await send({
      body: {
        text: t,
        voice_id: cfg.voice,
        language: opts.language ?? "ru",
        speed: cfg.speed,
        output_format: { codec: "wav", sample_rate: 24000 },
      },
      timeoutMs: cfg.timeoutMs,
    });
    if (res.status !== 200) return null;
    if (!res.type.includes("audio") || res.bytes.byteLength < 100) return null;
    const isWav = res.type.includes("wav");
    return { bytes: isWav ? fixWavSizes(res.bytes) : res.bytes, type: isWav ? "audio/wav" : res.type };
  } catch {
    return null;
  }
}
