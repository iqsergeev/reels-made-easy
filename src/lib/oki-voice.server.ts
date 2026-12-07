/**
 * Серверный контур голоса OKI: озвучка и распознавание через ключ на сервере.
 * Ключ в ответы и логи не попадает. Двусторонний диалог в реальном времени (фаза 2) здесь не строится.
 */
import { createClient } from "@supabase/supabase-js";
import { moscowDateKey } from "./calendar-slots";
import {
  OKI_STT_AUDIO_MAX_BYTES,
  OKI_STT_DAILY_CALL_CAP,
  OKI_STT_MODEL,
  OKI_TTS_DAILY_CHAR_CAP,
  OKI_TTS_LANGUAGE,
  OKI_TTS_MODEL,
  OKI_TTS_TEXT_MAX,
  OKI_VOICE_ID,
  spokenText,
} from "./oki-voice";
import { resolveOkiVoiceId } from "./oki-voices";

function ttsUrl(voiceId?: string): string {
  const id = resolveOkiVoiceId(voiceId ?? OKI_VOICE_ID);
  return `https://api.elevenlabs.io/v1/text-to-speech/${id}/stream`;
}
const STT_URL = "https://api.elevenlabs.io/v1/speech-to-text";

/**
 * Ключ лежит в секретах платформы. На Cloudflare/Nitro он приходит в bindings
 * (`globalThis.__env__`), а `process.env` его иногда не видит.
 * Значение в логи не пишем. Снимаем частую обёртку (кавычки, префикс), не ослабляя проверку sk_.
 */
function normalizeSecret(raw: string): string {
  let v = raw.replace(/^﻿/, "").trim();
  if (v.length >= 2) {
    const a = v[0];
    const b = v[v.length - 1];
    if ((a === '"' && b === '"') || (a === "'" && b === "'") || (a === "`" && b === "`")) {
      v = v.slice(1, -1).trim();
    }
  }
  v = v.replace(/^(xi-api-key|authorization|bearer|api[_-]?key)\s*[:=]\s*/i, "").trim();
  if (v.toLowerCase().startsWith("bearer ")) v = v.slice(7).trim();
  return v;
}

function asSecret(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const v = normalizeSecret(value);
  return v ? v : undefined;
}

function readServerSecret(name: string): string | undefined {
  const fromProcess = asSecret(process.env[name]);
  if (fromProcess) return fromProcess;

  const workerEnv = (globalThis as { __env__?: Record<string, unknown> }).__env__;
  const fromWorker = asSecret(workerEnv?.[name]);
  if (fromWorker) return fromWorker;

  try {
    const deno = (globalThis as { Deno?: { env?: { get?: (key: string) => string | undefined } } }).Deno;
    const fromDeno = asSecret(deno?.env?.get?.(name));
    if (fromDeno) return fromDeno;
  } catch {
    /* среда без Deno */
  }
  return undefined;
}

export function isOkiVoiceConfigured(): boolean {
  const key = readServerSecret("ELEVENLABS_API_KEY");
  return Boolean(key && key.startsWith("sk_") && key.length >= 20);
}

function apiKey(): string | null {
  const key = readServerSecret("ELEVENLABS_API_KEY");
  if (!key || !key.startsWith("sk_")) return null;
  return key;
}

type AuthOk = { ok: true; userId: string; token: string };
type AuthFail = { ok: false; status: number; error: string };

/** Проверка входа для HTTP-маршрута озвучки (тот же Bearer, что у серверных функций). */
export async function authorizeOkiVoiceRequest(request: Request): Promise<AuthOk | AuthFail> {
  const SUPABASE_URL = process.env["SUPABASE_URL"];
  const SUPABASE_PUBLISHABLE_KEY = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
    return { ok: false, status: 503, error: "auth_unconfigured" };
  }
  const authHeader = request.headers.get("authorization") ?? request.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return { ok: false, status: 401, error: "unauthorized" };
  const token = authHeader.slice("Bearer ".length).trim();
  if (!token || token.split(".").length !== 3) return { ok: false, status: 401, error: "unauthorized" };

  const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false, storage: undefined },
  });
  const { data, error } = await supabase.auth.getClaims(token);
  const userId = data?.claims?.sub;
  if (error || !userId || typeof userId !== "string") return { ok: false, status: 401, error: "unauthorized" };
  return { ok: true, userId, token };
}

type UsageRow = { user_id: string; day: string; tts_chars: number; stt_calls: number };

function usageDb() {
  return import("@/integrations/supabase/client.server").then(({ supabaseAdmin }) => supabaseAdmin as unknown as {
    from: (table: string) => {
      select: (cols: string) => { eq: (col: string, value: string) => { maybeSingle: () => PromiseLike<{ data: UsageRow | null; error: { code?: string } | null }> } };
      upsert: (row: Record<string, unknown>) => PromiseLike<{ error: { code?: string } | null }>;
    };
  });
}

async function loadUsage(userId: string): Promise<UsageRow | null> {
  const admin = await usageDb();
  const { data, error } = await admin
    .from("oki_voice_usage")
    .select("user_id, day, tts_chars, stt_calls")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    console.error("oki voice usage read failed", error.code ?? "error");
    return null;
  }
  if (!data) return null;
  const row = data;
  return {
    user_id: row.user_id,
    day: String(row.day ?? ""),
    tts_chars: Number(row.tts_chars) || 0,
    stt_calls: Number(row.stt_calls) || 0,
  };
}

async function saveUsage(row: UsageRow): Promise<boolean> {
  const admin = await usageDb();
  const { error } = await admin.from("oki_voice_usage").upsert({
    user_id: row.user_id,
    day: row.day,
    tts_chars: row.tts_chars,
    stt_calls: row.stt_calls,
    updated_at: new Date().toISOString(),
  });
  if (error) {
    console.error("oki voice usage write failed", error.code ?? "error");
    return false;
  }
  return true;
}

function todayRow(userId: string, prev: UsageRow | null): UsageRow {
  const day = moscowDateKey(new Date());
  if (prev && prev.day === day) return prev;
  return { user_id: userId, day, tts_chars: 0, stt_calls: 0 };
}

export async function consumeTtsChars(
  userId: string,
  chars: number,
): Promise<{ ok: true } | { ok: false; reason: "limit" }> {
  const prev = await loadUsage(userId);
  const row = todayRow(userId, prev);
  if (row.tts_chars + chars > OKI_TTS_DAILY_CHAR_CAP) return { ok: false, reason: "limit" };
  row.tts_chars += chars;
  await saveUsage(row);
  return { ok: true };
}

export async function consumeSttCall(
  userId: string,
): Promise<{ ok: true } | { ok: false; reason: "limit" }> {
  const prev = await loadUsage(userId);
  const row = todayRow(userId, prev);
  if (row.stt_calls + 1 > OKI_STT_DAILY_CALL_CAP) return { ok: false, reason: "limit" };
  row.stt_calls += 1;
  await saveUsage(row);
  return { ok: true };
}

async function globalCharsLeft(): Promise<number | null> {
  const key = apiKey();
  if (!key) return null;
  try {
    const res = await fetch("https://api.elevenlabs.io/v1/user", {
      headers: { "xi-api-key": key, Accept: "application/json" },
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { subscription?: { character_count?: number; character_limit?: number } };
    const used = Number(body.subscription?.character_count);
    const limit = Number(body.subscription?.character_limit);
    if (!Number.isFinite(used) || !Number.isFinite(limit)) return null;
    return Math.max(0, limit - used);
  } catch {
    return null;
  }
}

export async function streamOkiSpeech(text: string, voiceId?: string): Promise<{ ok: true; response: Response } | { ok: false; status: number; error: string }> {
  const key = apiKey();
  if (!key) return { ok: false, status: 503, error: "unavailable" };
  const spoken = spokenText(text).slice(0, OKI_TTS_TEXT_MAX);
  if (!spoken) return { ok: false, status: 400, error: "empty" };
  const left = await globalCharsLeft();
  if (left !== null && left < spoken.length) return { ok: false, status: 503, error: "unavailable" };

  let upstream: Response;
  try {
    upstream = await fetch(`${ttsUrl(voiceId)}?optimize_streaming_latency=3`, {
      method: "POST",
      headers: {
        "xi-api-key": key,
        "Content-Type": "application/json",
        Accept: "audio/mpeg",
      },
      body: JSON.stringify({
        text: spoken,
        model_id: OKI_TTS_MODEL,
        language_code: OKI_TTS_LANGUAGE,
        voice_settings: { stability: 0.5, similarity_boost: 0.75 },
      }),
    });
  } catch {
    return { ok: false, status: 502, error: "upstream" };
  }
  if (!upstream.ok || !upstream.body) {
    // Тело ошибки не логируем: там могут быть детали ключа или аккаунта.
    return { ok: false, status: upstream.status === 401 || upstream.status === 403 ? 503 : 502, error: "upstream" };
  }
  const contentType = upstream.headers.get("Content-Type") || "audio/mpeg";
  return {
    ok: true,
    response: new Response(upstream.body, {
      status: 200,
      headers: {
        "Content-Type": contentType.includes("audio") ? contentType : "audio/mpeg",
        "Cache-Control": "no-store",
      },
    }),
  };
}

export async function transcribeOkiSpeech(
  bytes: Uint8Array,
  mime: string,
): Promise<{ ok: true; text: string } | { ok: false; status: number; error: string }> {
  const key = apiKey();
  if (!key) return { ok: false, status: 503, error: "unavailable" };
  if (bytes.byteLength === 0 || bytes.byteLength > OKI_STT_AUDIO_MAX_BYTES) {
    return { ok: false, status: 400, error: "audio" };
  }
  const safeMime = mime.startsWith("audio/") ? mime : "audio/webm";
  const ext = safeMime.includes("mp4") || safeMime.includes("m4a") ? "m4a" : safeMime.includes("mpeg") || safeMime.includes("mp3") ? "mp3" : "webm";
  const form = new FormData();
  form.set("model_id", OKI_STT_MODEL);
  form.set("language_code", "ru");
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  form.set("file", new Blob([copy], { type: safeMime }), `speech.${ext}`);
  let upstream: Response;
  try {
    upstream = await fetch(STT_URL, {
      method: "POST",
      headers: { "xi-api-key": key, Accept: "application/json" },
      body: form,
    });
  } catch {
    return { ok: false, status: 502, error: "upstream" };
  }
  if (!upstream.ok) {
    return { ok: false, status: upstream.status === 401 || upstream.status === 403 ? 503 : 502, error: "upstream" };
  }
  const body = (await upstream.json()) as { text?: unknown };
  const text = typeof body.text === "string" ? body.text.replace(/\s+/g, " ").trim() : "";
  if (!text) return { ok: false, status: 400, error: "empty" };
  return { ok: true, text };
}


export async function readProfileOkiVoiceId(userId: string): Promise<string> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as unknown as {
      from: (table: string) => {
        select: (cols: string) => { eq: (col: string, value: string) => { maybeSingle: () => PromiseLike<{ data: { settings?: unknown } | null; error: { code?: string } | null }> } };
      };
    };
    const { data, error } = await admin.from("profiles").select("settings").eq("user_id", userId).maybeSingle();
    if (error) return resolveOkiVoiceId(OKI_VOICE_ID);
    const { parseSettingsVoiceId } = await import("./oki-voices");
    return parseSettingsVoiceId(data?.settings);
  } catch {
    return resolveOkiVoiceId(OKI_VOICE_ID);
  }
}

export async function writeProfileOkiVoiceId(userId: string, voiceId: string): Promise<boolean> {
  const id = resolveOkiVoiceId(voiceId);
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as unknown as {
      from: (table: string) => {
        select: (cols: string) => { eq: (col: string, value: string) => { maybeSingle: () => PromiseLike<{ data: { settings?: unknown } | null; error: unknown }> } };
        update: (row: Record<string, unknown>) => { eq: (col: string, value: string) => PromiseLike<{ error: { code?: string } | null }> };
      };
    };
    const { data } = await admin.from("profiles").select("settings").eq("user_id", userId).maybeSingle();
    const { mergeSettingsVoiceId } = await import("./oki-voices");
    const settings = mergeSettingsVoiceId(data?.settings, id);
    const { error } = await admin.from("profiles").update({ settings }).eq("user_id", userId);
    if (error) {
      console.error("oki voice prefs write failed", error.code ?? "error");
      return false;
    }
    return true;
  } catch {
    return false;
  }
}
