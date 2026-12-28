/**
 * ElevenLabs API через ключ самого пользователя (модуль «ElevenLabs» в «Модулях», 1.443).
 * Голоса берём у сервиса по запросу, у себя не храним. Озвучка (synthesizeSpeech) - общая для любых
 * озвученных видео: аватар сейчас, другие видео с голосом потом. Ключ приходит аргументом, в логах его нет.
 */
import type { ModuleKeyError } from "./module-keys";

const BASE = "https://api.elevenlabs.io";
type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export const ELEVEN_TTS_MODEL = "eleven_multilingual_v2";

function headers(key: string, json = false): Record<string, string> {
  return { "xi-api-key": key, ...(json ? { "Content-Type": "application/json" } : {}) };
}

export async function checkElevenKey(
  key: string,
  f: FetchLike = fetch,
): Promise<{ ok: true } | { ok: false; error: ModuleKeyError }> {
  try {
    const res = await f(BASE + "/v2/voices?page_size=1", {
      headers: headers(key),
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 200) return { ok: true };
    if (res.status === 401) return { ok: false, error: "invalid" };
    if (res.status === 403) return { ok: false, error: "forbidden" };
    return { ok: false, error: "unreachable" };
  } catch {
    return { ok: false, error: "unreachable" };
  }
}

export type ElevenVoice = {
  id: string;
  name: string;
  language: string | null;
  gender: string | null;
  preview: string | null;
  own: boolean;
};

const s = (v: unknown) => (typeof v === "string" && v ? v : null);

export async function listElevenVoices(
  key: string,
  opts: { query?: string | null; token?: string | null },
  f: FetchLike = fetch,
): Promise<
  | { ok: true; items: ElevenVoice[]; next: string | null }
  | { ok: false; error: "auth" | "provider" }
> {
  const q = new URLSearchParams({ page_size: "50" });
  if (opts.query) q.set("search", opts.query);
  if (opts.token) q.set("next_page_token", opts.token);
  try {
    const res = await f(BASE + "/v2/voices?" + q.toString(), {
      headers: headers(key),
      signal: AbortSignal.timeout(20_000),
    });
    if (res.status === 401 || res.status === 403) return { ok: false, error: "auth" };
    if (res.status !== 200) return { ok: false, error: "provider" };
    const json = (await res.json()) as {
      voices?: Record<string, unknown>[];
      has_more?: boolean;
      next_page_token?: string | null;
    };
    const items = (json.voices ?? [])
      .filter((v) => s(v["voice_id"]))
      .map((v) => {
        const labels = (v["labels"] ?? {}) as Record<string, unknown>;
        const cat = s(v["category"]);
        return {
          id: String(v["voice_id"]),
          name: s(v["name"]) ?? "Голос",
          language: s(labels["language"]) ?? s(labels["accent"]),
          gender: s(labels["gender"]),
          preview: s(v["preview_url"]),
          own: cat != null && cat !== "premade",
        };
      });
    return { ok: true, items, next: json.has_more ? s(json.next_page_token) : null };
  } catch {
    return { ok: false, error: "provider" };
  }
}

/** Текст -> mp3 голосом voiceId. Общая функция для озвученных видео. */
export async function synthesizeSpeech(
  key: string,
  voiceId: string,
  text: string,
  f: FetchLike = fetch,
): Promise<
  | { ok: true; audio: Uint8Array; mime: "audio/mpeg" }
  | { ok: false; error: "auth" | "credits" | "provider" }
> {
  // Русские ударения только в тексте, который уходит в озвучку (субтитры берут исходный сценарий).
  const { applyRussianStress } = await import("./russian-stress");
  const spoken = await applyRussianStress(text, { format: "unicode" });
  try {
    const res = await f(
      BASE + "/v1/text-to-speech/" + encodeURIComponent(voiceId) + "?output_format=mp3_44100_128",
      {
        method: "POST",
        headers: headers(key, true),
        body: JSON.stringify({ text: spoken, model_id: ELEVEN_TTS_MODEL }),
        signal: AbortSignal.timeout(120_000),
      },
    );
    if (res.status === 401 || res.status === 403) return { ok: false, error: "auth" };
    if (res.status === 402) return { ok: false, error: "credits" };
    if (!res.ok) {
      const t = await res.text().catch(() => "");
      if (/quota|credit/i.test(t)) return { ok: false, error: "credits" };
      return { ok: false, error: "provider" };
    }
    const audio = new Uint8Array(await res.arrayBuffer());
    if (!audio.length) return { ok: false, error: "provider" };
    return { ok: true, audio, mime: "audio/mpeg" };
  } catch {
    return { ok: false, error: "provider" };
  }
}
