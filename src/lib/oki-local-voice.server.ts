/**
 * Клиент локального сервера голоса OKI (только сервер).
 * Адрес и токен: сначала переменные LOCAL_VOICE_URL / LOCAL_VOICE_TOKEN, затем Supabase Vault
 * (функция oki_local_voice_config, доступна только service_role). Токен не логируем и не отдаём в браузер.
 */
import {
  createBreaker,
  LOCAL_STT_TIMEOUT_MS,
  LOCAL_TTS_FIRST_BYTE_MS,
  normalizeLocalVoiceUrl,
} from "./oki-local-voice";

export type LocalVoiceConfig = { url: string; token: string };

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

function readEnv(name: string): string | undefined {
  const fromProcess = typeof process !== "undefined" ? process.env?.[name] : undefined;
  if (typeof fromProcess === "string" && fromProcess.trim()) return fromProcess.trim();
  const workerEnv = (globalThis as { __env__?: Record<string, unknown> }).__env__;
  const v = workerEnv?.[name];
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}

export function localConfigFrom(url: string | null | undefined, token: string | null | undefined): LocalVoiceConfig | null {
  const u = normalizeLocalVoiceUrl(url);
  const t = (token ?? "").trim();
  if (!u || t.length < 16) return null;
  return { url: u, token: t };
}

let cached: { at: number; cfg: LocalVoiceConfig | null } | null = null;
const CFG_TTL_MS = 2 * 60_000;
const CFG_MISS_TTL_MS = 60_000;

type RawConfig = { url?: string | null; token?: string | null } | null;

async function loadRawFromVault(): Promise<RawConfig> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as unknown as {
      rpc: (fn: string) => PromiseLike<{ data: unknown; error: { code?: string } | null }>;
    };
    const { data, error } = await admin.rpc("oki_local_voice_config");
    if (error) {
      console.error("oki local voice config read failed", error.code ?? "error");
      return null;
    }
    return (Array.isArray(data) ? data[0] : data) as RawConfig;
  } catch {
    return null;
  }
}

async function loadFromVault(): Promise<LocalVoiceConfig | null> {
  const row = await loadRawFromVault();
  return localConfigFrom(row?.url, row?.token);
}

/** Токен своего сервера (переменная или Vault), даже если адрес ещё не задан. */
export async function loadLocalVoiceToken(): Promise<string | null> {
  const fromEnv = readEnv("LOCAL_VOICE_TOKEN");
  if (fromEnv && fromEnv.length >= 16) return fromEnv;
  const row = await loadRawFromVault();
  const t = (row?.token ?? "").trim();
  return t.length >= 16 ? t : null;
}

/** Записать новый адрес своего сервера в Vault (функция oki_local_voice_set_url, только service_role). */
export async function saveLocalVoiceUrl(url: string): Promise<boolean> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as unknown as {
      rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ error: { code?: string } | null }>;
    };
    const { error } = await admin.rpc("oki_local_voice_set_url", { p_url: url });
    if (error) {
      console.error("oki local voice url write failed", error.code ?? "error");
      return false;
    }
    cached = null;
    return true;
  } catch {
    return false;
  }
}

/** Настройки локального сервера или null, если он не задан. Кэш в изоляте на несколько минут. */
export async function loadLocalVoiceConfig(): Promise<LocalVoiceConfig | null> {
  const fromEnv = localConfigFrom(readEnv("LOCAL_VOICE_URL"), readEnv("LOCAL_VOICE_TOKEN"));
  if (fromEnv) return fromEnv;
  const now = Date.now();
  if (cached && now - cached.at < (cached.cfg ? CFG_TTL_MS : CFG_MISS_TTL_MS)) return cached.cfg;
  const cfg = await loadFromVault();
  cached = { at: now, cfg };
  return cfg;
}

export function resetLocalVoiceConfigCache() {
  cached = null;
}

export const localBreaker = createBreaker();

/**
 * Озвучка на локальном сервере. Ждём только заголовки (первый байт) не дольше timeoutMs,
 * дальше поток идёт как есть. Любая ошибка - null, вызывающий уходит на запасной провайдер.
 */
export async function localSpeech(
  cfg: LocalVoiceConfig,
  text: string,
  speaker: string,
  opts: { fetchImpl?: FetchLike; timeoutMs?: number } = {},
): Promise<Response | null> {
  const doFetch = opts.fetchImpl ?? (fetch as FetchLike);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? LOCAL_TTS_FIRST_BYTE_MS);
  try {
    const res = await doFetch(`${cfg.url}/tts`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json", Accept: "audio/mpeg" },
      body: JSON.stringify({ text, speaker }),
      signal: ctrl.signal,
    });
    if (!res.ok || !res.body) return null;
    const type = res.headers.get("Content-Type") || "";
    if (!type.includes("audio")) return null;
    return res;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Распознавание на локальном сервере. Ошибка или пусто - null. */
export async function localTranscribe(
  cfg: LocalVoiceConfig,
  bytes: Uint8Array,
  mime: string,
  opts: { fetchImpl?: FetchLike; timeoutMs?: number } = {},
): Promise<string | null> {
  const doFetch = opts.fetchImpl ?? (fetch as FetchLike);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? LOCAL_STT_TIMEOUT_MS);
  try {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const form = new FormData();
    form.set("file", new Blob([copy], { type: mime }), "speech");
    const res = await doFetch(`${cfg.url}/stt`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.token}`, Accept: "application/json" },
      body: form,
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { text?: unknown };
    const text = typeof body.text === "string" ? body.text.replace(/\s+/g, " ").trim() : "";
    return text || null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
