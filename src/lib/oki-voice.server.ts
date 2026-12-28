/**
 * Серверный контур голоса OKI: озвучка и распознавание через ключ на сервере.
 * Ключ в ответы и логи не попадает. Двусторонний диалог в реальном времени (фаза 2) здесь не строится.
 */
import { createClient } from "@supabase/supabase-js";
import { moscowDateKey } from "./calendar-slots";
import {
  allowDailyVoiceUse,
  OKI_STT_AUDIO_MAX_BYTES,
  OKI_STT_DAILY_CALL_CAP,
  OKI_STT_MODEL,
  OKI_TTS_DAILY_CHAR_CAP,
  OKI_TTS_LANGUAGE,
  OKI_TTS_MODEL,
  OKI_TTS_STREAM_LATENCY,
  OKI_TTS_TEXT_MAX,
  OKI_VOICE_ID,
  correctOkiTranscript,
  spokenText,
} from "./oki-voice";
import { resolveOkiVoiceId } from "./oki-voices";
import { loadUserFeatures } from "./user-features";
import { keepAlive } from "./keep-alive.server";
import { localSpeakerFor, parseOkiVoiceProvider, type OkiVoiceProvider } from "./oki-local-voice";
import {
  loadLocalVoiceConfig,
  localBreaker,
  localSpeech,
  localTranscribe,
  resetLocalVoiceConfigCache,
} from "./oki-local-voice.server";
import { cloneBreaker, cloneSpeech, loadCloneVoiceConfig } from "./oki-clone-voice.server";
import { grokBreaker, grokSpeech, loadGrokVoiceConfig } from "./oki-grok-voice.server";
import { createSttRunner, type SttOutcome } from "./oki-stt-dedupe";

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
    const deno = (globalThis as { Deno?: { env?: { get?: (key: string) => string | undefined } } })
      .Deno;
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

/** OKI_VOICE_PROVIDER: local | eleven | auto (по умолчанию auto - сначала свой сервер, затем облачный). */
export function okiVoiceProvider(): OkiVoiceProvider {
  return parseOkiVoiceProvider(readServerSecret("OKI_VOICE_PROVIDER"));
}

/**
 * Прежняя цепочка озвучки (клон на Mac -> свой сервер -> облачный голос). С 1.419 выключена решением владельца:
 * голос OKI - только leo, при сбое панель показывает «Голос временно недоступен». Код оставлен, включать не нужно.
 */
export const OKI_LEGACY_TTS_CHAIN = false;

/** Голос доступен, если настроен свой сервер или облачный ключ (с учётом выбранного провайдера). */
export async function isOkiVoiceAvailable(): Promise<boolean> {
  if (!OKI_LEGACY_TTS_CHAIN) return Boolean(loadGrokVoiceConfig());
  const provider = okiVoiceProvider();
  if (provider !== "local" && isOkiVoiceConfigured()) return true;
  if (provider === "eleven") return false;
  return Boolean(await loadLocalVoiceConfig());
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
  const authHeader =
    request.headers.get("authorization") ?? request.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return { ok: false, status: 401, error: "unauthorized" };
  const token = authHeader.slice("Bearer ".length).trim();
  if (!token || token.split(".").length !== 3)
    return { ok: false, status: 401, error: "unauthorized" };

  const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false, storage: undefined },
  });
  const { data, error } = await supabase.auth.getClaims(token);
  const userId = data?.claims?.sub;
  if (error || !userId || typeof userId !== "string")
    return { ok: false, status: 401, error: "unauthorized" };
  return { ok: true, userId, token };
}

type UsageRow = { user_id: string; day: string; tts_chars: number; stt_calls: number };

function usageDb() {
  return import("@/integrations/supabase/client.server").then(
    ({ supabaseAdmin }) =>
      supabaseAdmin as unknown as {
        from: (table: string) => {
          select: (cols: string) => {
            eq: (
              col: string,
              value: string,
            ) => {
              maybeSingle: () => PromiseLike<{
                data: UsageRow | null;
                error: { code?: string } | null;
              }>;
            };
          };
          upsert: (
            row: Record<string, unknown>,
          ) => PromiseLike<{ error: { code?: string } | null }>;
        };
      },
  );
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

const adminCache = new Map<string, { at: number; admin: Promise<boolean> }>();
const ADMIN_TTL_MS = 10 * 60_000;

async function isVoiceAdmin(userId: string): Promise<boolean> {
  const hit = adminCache.get(userId);
  if (hit && Date.now() - hit.at < ADMIN_TTL_MS) return hit.admin;
  const admin = isVoiceAdminUncached(userId);
  adminCache.set(userId, { at: Date.now(), admin });
  if (adminCache.size > 500) adminCache.delete(adminCache.keys().next().value as string);
  return admin;
}

async function isVoiceAdminUncached(userId: string): Promise<boolean> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return (await loadUserFeatures(supabaseAdmin, userId)).admin;
  } catch (e) {
    console.error("oki voice admin check failed", e);
    return false;
  }
}

/** Лучшая попытка не списывать повтор той же реплики в этом изоляте. */
const chargedTtsKeys = new Set<string>();
const CHARGED_TTS_MAX = 400;

function ttsChargeKey(userId: string, day: string, text: string): string {
  return `${userId}:${day}:${text}`;
}

function rememberChargedTts(key: string) {
  chargedTtsKeys.add(key);
  if (chargedTtsKeys.size > CHARGED_TTS_MAX) {
    const first = chargedTtsKeys.values().next().value;
    if (first !== undefined) chargedTtsKeys.delete(first);
  }
}

export async function consumeTtsChars(
  userId: string,
  chars: number,
  text?: string,
): Promise<{ ok: true } | { ok: false; reason: "limit" }> {
  const [prev, admin] = await Promise.all([loadUsage(userId), isVoiceAdmin(userId)]);
  const row = todayRow(userId, prev);
  const key = text ? ttsChargeKey(userId, row.day, text) : "";
  const alreadyCharged = Boolean(key && chargedTtsKeys.has(key));
  const decision = allowDailyVoiceUse({
    admin,
    used: row.tts_chars,
    add: chars,
    cap: OKI_TTS_DAILY_CHAR_CAP,
    alreadyCharged,
  });
  if (decision === "limit") return { ok: false, reason: "limit" };
  if (decision === "replay") return { ok: true };
  row.tts_chars += chars;
  keepAlive(saveUsage(row));
  if (key) rememberChargedTts(key);
  return { ok: true };
}

export async function consumeSttCall(
  userId: string,
): Promise<{ ok: true } | { ok: false; reason: "limit" }> {
  const [prev, admin] = await Promise.all([loadUsage(userId), isVoiceAdmin(userId)]);
  const row = todayRow(userId, prev);
  const decision = allowDailyVoiceUse({
    admin,
    used: row.stt_calls,
    add: 1,
    cap: OKI_STT_DAILY_CALL_CAP,
  });
  if (decision === "limit") return { ok: false, reason: "limit" };
  row.stt_calls += 1;
  keepAlive(saveUsage(row));
  return { ok: true };
}

type QuotaCache = { at: number; left: number | null; inflight: Promise<number | null> | null };
const quotaCache: QuotaCache = { at: 0, left: null, inflight: null };
const QUOTA_TTL_MS = 60_000;

async function fetchCharsLeft(): Promise<number | null> {
  const key = apiKey();
  if (!key) return null;
  try {
    const res = await fetch("https://api.elevenlabs.io/v1/user", {
      headers: { "xi-api-key": key, Accept: "application/json" },
    });
    if (!res.ok) return null;
    const body = (await res.json()) as {
      subscription?: { character_count?: number; character_limit?: number };
    };
    const used = Number(body.subscription?.character_count);
    const limit = Number(body.subscription?.character_limit);
    if (!Number.isFinite(used) || !Number.isFinite(limit)) return null;
    return Math.max(0, limit - used);
  } catch {
    return null;
  }
}

/** Не блокирует озвучку: свежий кэш или последнее известное значение, обновление в фоне. */
function peekCharsLeft(): number | null {
  if (quotaCache.at && Date.now() - quotaCache.at < QUOTA_TTL_MS) return quotaCache.left;
  if (!quotaCache.inflight) {
    quotaCache.inflight = fetchCharsLeft()
      .then((left) => {
        quotaCache.at = Date.now();
        quotaCache.left = left;
        quotaCache.inflight = null;
        return left;
      })
      .catch(() => {
        quotaCache.inflight = null;
        return quotaCache.left;
      });
  }
  return quotaCache.left;
}

type TtsCacheEntry = { at: number; bytes: Uint8Array; type: string };
const ttsCache = new Map<string, TtsCacheEntry>();
const TTS_CACHE_MAX = 6;
const TTS_CACHE_TTL_MS = 10 * 60_000;

function ttsCacheGet(text: string): TtsCacheEntry | null {
  const hit = ttsCache.get(text);
  if (!hit) return null;
  if (Date.now() - hit.at > TTS_CACHE_TTL_MS) {
    ttsCache.delete(text);
    return null;
  }
  return hit;
}

function ttsCacheSet(text: string, entry: TtsCacheEntry) {
  ttsCache.set(text, entry);
  while (ttsCache.size > TTS_CACHE_MAX) {
    const oldest = ttsCache.keys().next().value;
    if (oldest === undefined) break;
    ttsCache.delete(oldest);
  }
}

/** Голос leo через xAI - только платным (или владельцу), проверка на сервере. */
async function paidForGrokVoice(userId: string): Promise<boolean> {
  try {
    const { assertOkiPaid } = await import("./ai-client.server");
    await assertOkiPaid(userId);
    return true;
  } catch {
    return false;
  }
}

function audioResponse(bytes: Uint8Array<ArrayBuffer>, type: string): Response {
  return new Response(bytes, {
    status: 200,
    headers: { "Content-Type": type, "Cache-Control": "no-store" },
  });
}

export async function streamOkiSpeech(
  text: string,
  voiceId?: string,
  opts: { userId?: string | undefined } = {},
): Promise<{ ok: true; response: Response } | { ok: false; status: number; error: string }> {
  const started = Date.now();
  const clean = spokenText(text).slice(0, OKI_TTS_TEXT_MAX);
  if (!clean) return { ok: false, status: 400, error: "empty" };
  // Ударения для озвучки: копия текста с разметкой, исходный текст (чат, субтитры) не меняется.
  const { applyRussianStress } = await import("./russian-stress");
  const spoken = await applyRussianStress(clean, { format: "unicode" });

  // Голос OKI (1.417): мужской leo через xAI, чуть быстрее обычного. Только платным.
  // С 1.419 запасных голосов нет: нет подписки - 402, сбой или долгий ответ - 503 («Голос временно недоступен»).
  const grok = opts.userId ? loadGrokVoiceConfig() : null;
  if (!OKI_LEGACY_TTS_CHAIN) {
    if (!grok || !opts.userId) return { ok: false, status: 503, error: "unavailable" };
    if (!(await paidForGrokVoice(opts.userId)))
      return { ok: false, status: 402, error: "subscription" };
    if (!grokBreaker.allow()) return { ok: false, status: 503, error: "unavailable" };
  }
  if (grok && opts.userId && grokBreaker.allow() && (await paidForGrokVoice(opts.userId))) {
    const gKey = "grok:" + grok.voice + ":" + grok.speed + ":" + spoken;
    const hit = ttsCacheGet(gKey);
    if (hit) {
      const copy = new Uint8Array(hit.bytes.byteLength);
      copy.set(hit.bytes);
      console.info(
        "[oki-voice]",
        JSON.stringify({
          stage: "tts",
          provider: "grok",
          cache: true,
          chars: spoken.length,
          ms: Date.now() - started,
        }),
      );
      return { ok: true, response: audioResponse(copy, hit.type) };
    }
    const got = await grokSpeech(grok, spoken);
    if (got) {
      grokBreaker.ok();
      const keep = new Uint8Array(got.bytes.byteLength);
      keep.set(got.bytes);
      ttsCacheSet(gKey, { at: Date.now(), bytes: keep, type: got.type });
      console.info(
        "[oki-voice]",
        JSON.stringify({
          stage: "tts",
          provider: "grok",
          chars: spoken.length,
          ms: Date.now() - started,
        }),
      );
      return { ok: true, response: audioResponse(got.bytes, got.type) };
    }
    grokBreaker.fail();
    console.info(
      "[oki-voice]",
      JSON.stringify({
        stage: "tts",
        provider: "grok",
        fallback: OKI_LEGACY_TTS_CHAIN,
        ms: Date.now() - started,
      }),
    );
    if (!OKI_LEGACY_TTS_CHAIN) return { ok: false, status: 503, error: "unavailable" };
  }
  if (!OKI_LEGACY_TTS_CHAIN) return { ok: false, status: 503, error: "unavailable" };

  // Свой голос OKI (клон) на отдельном сервере, если он задан. Медленно или недоступен - дальше текущий голос.
  const clone = loadCloneVoiceConfig();
  if (clone && cloneBreaker.allow()) {
    const got = await cloneSpeech(clone, spoken);
    if (got && got !== "skip") {
      cloneBreaker.ok();
      console.info(
        "[oki-voice]",
        JSON.stringify({
          stage: "tts",
          provider: "clone",
          chars: spoken.length,
          ms: Date.now() - started,
        }),
      );
      return {
        ok: true,
        response: new Response(got.bytes, {
          status: 200,
          headers: { "Content-Type": got.type, "Cache-Control": "no-store" },
        }),
      };
    }
    if (got === null) {
      cloneBreaker.fail();
      console.info(
        "[oki-voice]",
        JSON.stringify({
          stage: "tts",
          provider: "clone",
          fallback: true,
          ms: Date.now() - started,
        }),
      );
    }
  }

  const provider = okiVoiceProvider();
  if (provider !== "eleven") {
    const cfg = await loadLocalVoiceConfig();
    if (cfg && localBreaker.allow()) {
      const res = await localSpeech(cfg, spoken, localSpeakerFor(voiceId));
      if (res?.body) {
        localBreaker.ok();
        console.info(
          "[oki-voice]",
          JSON.stringify({
            stage: "tts",
            provider: "local",
            chars: spoken.length,
            ttfb_ms: Date.now() - started,
          }),
        );
        return {
          ok: true,
          response: new Response(res.body, {
            status: 200,
            headers: {
              "Content-Type": res.headers.get("Content-Type") || "audio/mpeg",
              "Cache-Control": "no-store",
            },
          }),
        };
      }
      localBreaker.fail();
      resetLocalVoiceConfigCache();
      console.info(
        "[oki-voice]",
        JSON.stringify({ stage: "tts", provider: "local", fallback: provider === "auto" }),
      );
    }
    if (provider === "local") return { ok: false, status: 503, error: "unavailable" };
  }

  const key = apiKey();
  if (!key) return { ok: false, status: 503, error: "unavailable" };

  const left = peekCharsLeft();
  if (left !== null && left < spoken.length)
    return { ok: false, status: 503, error: "unavailable" };

  const cacheKey = `${voiceId ?? ""}:${spoken}`;
  const cached = ttsCacheGet(cacheKey);
  if (cached) {
    const copy = new Uint8Array(cached.bytes.byteLength);
    copy.set(cached.bytes);
    console.info(
      "[oki-voice]",
      JSON.stringify({ stage: "tts", cache: true, chars: spoken.length, ms: Date.now() - started }),
    );
    return {
      ok: true,
      response: new Response(copy, {
        status: 200,
        headers: { "Content-Type": cached.type, "Cache-Control": "no-store" },
      }),
    };
  }

  let upstream: Response;
  try {
    upstream = await fetch(
      `${ttsUrl(voiceId)}?optimize_streaming_latency=${OKI_TTS_STREAM_LATENCY}`,
      {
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
      },
    );
  } catch {
    return { ok: false, status: 502, error: "upstream" };
  }
  if (!upstream.ok || !upstream.body) {
    // Тело ошибки не логируем: там могут быть детали ключа или аккаунта.
    return {
      ok: false,
      status: upstream.status === 401 || upstream.status === 403 ? 503 : 502,
      error: "upstream",
    };
  }
  const contentType = upstream.headers.get("Content-Type") || "audio/mpeg";
  const type = contentType.includes("audio") ? contentType : "audio/mpeg";
  const ttfb = Date.now() - started;
  const [toClient, toCache] = upstream.body.tee();
  void (async () => {
    try {
      const buf = new Uint8Array(await new Response(toCache).arrayBuffer());
      if (buf.byteLength > 0) ttsCacheSet(cacheKey, { at: Date.now(), bytes: buf, type });
    } catch {
      /* кэш необязателен */
    }
  })();
  console.info(
    "[oki-voice]",
    JSON.stringify({ stage: "tts", cache: false, chars: spoken.length, ttfb_ms: ttfb }),
  );
  return {
    ok: true,
    response: new Response(toClient, {
      status: 200,
      headers: {
        "Content-Type": type,
        "Cache-Control": "no-store",
      },
    }),
  };
}

export async function transcribeOkiSpeech(
  bytes: Uint8Array,
  mime: string,
): Promise<{ ok: true; text: string } | { ok: false; status: number; error: string }> {
  if (bytes.byteLength === 0 || bytes.byteLength > OKI_STT_AUDIO_MAX_BYTES) {
    return { ok: false, status: 400, error: "audio" };
  }
  const safeMime = mime.startsWith("audio/") ? mime : "audio/webm";
  const provider = okiVoiceProvider();
  if (provider !== "eleven") {
    const cfg = await loadLocalVoiceConfig();
    if (cfg && localBreaker.allow()) {
      const sttStarted = Date.now();
      const text = await localTranscribe(cfg, bytes, safeMime);
      // Текст речи в журнал не пишем: только исход, размер и время.
      console.info(
        "[oki-voice]",
        JSON.stringify({
          stage: "stt",
          provider: "local",
          ok: Boolean(text),
          kb: Math.round(bytes.byteLength / 1024),
          mime: safeMime,
          ms: Date.now() - sttStarted,
        }),
      );
      if (text) {
        localBreaker.ok();
        return { ok: true, text: correctOkiTranscript(text) };
      }
      localBreaker.fail();
      resetLocalVoiceConfigCache();
    } else {
      console.info(
        "[oki-voice]",
        JSON.stringify({ stage: "stt", provider: "local", skipped: cfg ? "breaker" : "no_config" }),
      );
    }
    if (provider === "local") return { ok: false, status: 503, error: "unavailable" };
  }
  const key = apiKey();
  if (!key) return { ok: false, status: 503, error: "unavailable" };
  const ext =
    safeMime.includes("mp4") || safeMime.includes("m4a")
      ? "m4a"
      : safeMime.includes("mpeg") || safeMime.includes("mp3")
        ? "mp3"
        : "webm";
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
    return {
      ok: false,
      status: upstream.status === 401 || upstream.status === 403 ? 503 : 502,
      error: "upstream",
    };
  }
  const body = (await upstream.json()) as { text?: unknown };
  const text = typeof body.text === "string" ? body.text.replace(/\s+/g, " ").trim() : "";
  if (!text) return { ok: false, status: 400, error: "empty" };
  return { ok: true, text: correctOkiTranscript(text) };
}

export async function readProfileOkiVoiceId(userId: string): Promise<string> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as unknown as {
      from: (table: string) => {
        select: (cols: string) => {
          eq: (
            col: string,
            value: string,
          ) => {
            maybeSingle: () => PromiseLike<{
              data: { settings?: unknown } | null;
              error: { code?: string } | null;
            }>;
          };
        };
      };
    };
    const { data, error } = await admin
      .from("profiles")
      .select("settings")
      .eq("user_id", userId)
      .maybeSingle();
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
        select: (cols: string) => {
          eq: (
            col: string,
            value: string,
          ) => {
            maybeSingle: () => PromiseLike<{ data: { settings?: unknown } | null; error: unknown }>;
          };
        };
        update: (row: Record<string, unknown>) => {
          eq: (col: string, value: string) => PromiseLike<{ error: { code?: string } | null }>;
        };
      };
    };
    const { data } = await admin
      .from("profiles")
      .select("settings")
      .eq("user_id", userId)
      .maybeSingle();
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

/**
 * Распознавание одной реплики с лимитом (1.423). С номером запроса от клиента повтор после обрыва не
 * запускает второе распознавание и не списывает суточный лимит второй раз: он подхватывает первое.
 * Память процесса: на нескольких экземплярах сервера защита работает в пределах одного экземпляра.
 */
const sttRunner = createSttRunner({
  available: () => isOkiVoiceAvailable(),
  consume: (userId) => consumeSttCall(userId),
  transcribe: async (bytes, mime) => {
    const res = await transcribeOkiSpeech(bytes, mime);
    return res.ok ? { ok: true, text: res.text } : { ok: false, error: res.error };
  },
  log: (event) => console.info("[oki-voice]", JSON.stringify(event)),
});

export function runOkiStt(
  userId: string,
  reqId: string | undefined,
  bytes: Uint8Array,
  mime: string,
): Promise<SttOutcome> {
  return sttRunner.run(userId, reqId, bytes, mime);
}
