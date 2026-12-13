/**
 * HeyGen API (v3) через ключ самого пользователя (модуль «HeyGen» в «Модулях», 1.443).
 * Аватары, голоса, статус и готовое видео берём у сервиса по запросу - у себя их не храним.
 * Ключ приходит аргументом (из Vault), в логах и ответах его нет.
 */
import type { ModuleKeyError } from "./module-keys";

const BASE = "https://api.heygen.com";
type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

async function call(key: string, path: string, init: RequestInit = {}, f: FetchLike = fetch): Promise<{ status: number; json: Record<string, unknown> }> {
  const headers: Record<string, string> = { "x-api-key": key, Accept: "application/json" };
  if (init.body && typeof init.body === "string") headers["Content-Type"] = "application/json";
  const res = await f(BASE + path, { ...init, headers: { ...headers, ...((init.headers as Record<string, string>) ?? {}) }, signal: AbortSignal.timeout(30_000) });
  let json: Record<string, unknown> = {};
  try {
    json = (await res.json()) as Record<string, unknown>;
  } catch {
    json = {};
  }
  return { status: res.status, json };
}

function errMsg(json: Record<string, unknown>): string {
  const e = json["error"] as { code?: string; message?: string } | undefined;
  return String(e?.code ?? e?.message ?? "").slice(0, 200);
}

/** Проверка ключа: профиль аккаунта. */
export async function checkHeygenKey(key: string, f: FetchLike = fetch): Promise<{ ok: true } | { ok: false; error: ModuleKeyError }> {
  try {
    const r = await call(key, "/v3/users/me", { method: "GET" }, f);
    if (r.status === 200) return { ok: true };
    if (r.status === 401) return { ok: false, error: "invalid" };
    if (r.status === 403) return { ok: false, error: "forbidden" };
    return { ok: false, error: "unreachable" };
  } catch {
    return { ok: false, error: "unreachable" };
  }
}

export type HeygenAvatar = { id: string; name: string; image: string | null; video: string | null; gender: string | null; own: boolean; voiceId: string | null };
export type HeygenVoice = { id: string; name: string; language: string | null; gender: string | null; preview: string | null; own: boolean; professional: boolean };
export type Page<T> = { ok: true; items: T[]; next: string | null } | { ok: false; error: "auth" | "provider" };

const s = (v: unknown) => (typeof v === "string" && v ? v : null);

export async function listHeygenAvatars(key: string, opts: { own: boolean; token?: string | null }, f: FetchLike = fetch): Promise<Page<HeygenAvatar>> {
  const q = new URLSearchParams({ ownership: opts.own ? "private" : "public", limit: "50" });
  if (opts.token) q.set("token", opts.token);
  try {
    const r = await call(key, "/v3/avatars/looks?" + q.toString(), { method: "GET" }, f);
    if (r.status === 401 || r.status === 403) return { ok: false, error: "auth" };
    if (r.status !== 200) return { ok: false, error: "provider" };
    const data = Array.isArray(r.json["data"]) ? (r.json["data"] as Record<string, unknown>[]) : [];
    const items = data
      .filter((a) => s(a["id"]) && (a["status"] == null || a["status"] === "completed" || a["status"] === "ready" || a["status"] === "active"))
      .map((a) => ({ id: String(a["id"]), name: s(a["name"]) ?? "Аватар", image: s(a["preview_image_url"]), video: s(a["preview_video_url"]), gender: s(a["gender"]), own: opts.own, voiceId: s(a["default_voice_id"]) }));
    return { ok: true, items, next: r.json["has_more"] ? s(r.json["next_token"]) : null };
  } catch {
    return { ok: false, error: "provider" };
  }
}

export async function listHeygenVoices(
  key: string,
  opts: { own: boolean; language?: string | null; gender?: string | null; query?: string | null; token?: string | null },
  f: FetchLike = fetch,
): Promise<Page<HeygenVoice>> {
  const q = new URLSearchParams({ type: opts.own ? "private" : "public", limit: "50" });
  if (!opts.own) {
    if (opts.language) q.set("language", opts.language);
    if (opts.gender) q.set("gender", opts.gender);
    if (opts.query) q.set("query", opts.query);
  }
  if (opts.token) q.set("token", opts.token);
  try {
    const r = await call(key, "/v3/models/audio/voices?" + q.toString(), { method: "GET" }, f);
    if (r.status === 401 || r.status === 403) return { ok: false, error: "auth" };
    if (r.status !== 200) return { ok: false, error: "provider" };
    const data = Array.isArray(r.json["data"]) ? (r.json["data"] as Record<string, unknown>[]) : [];
    const items = data
      .filter((v) => s(v["voice_id"]) && (v["status"] == null || String(v["status"]).toLowerCase() === "active"))
      .map((v) => ({ id: String(v["voice_id"]), name: s(v["name"]) ?? "Голос", language: s(v["language"]), gender: s(v["gender"]), preview: s(v["preview_audio_url"]), own: opts.own, professional: v["mode"] === "professional" }));
    return { ok: true, items, next: r.json["has_more"] ? s(r.json["next_token"]) : null };
  } catch {
    return { ok: false, error: "provider" };
  }
}

/** Загрузить файл (фото или речь) в аккаунт пользователя у сервиса. */
export async function uploadHeygenAsset(key: string, bytes: Uint8Array, mime: string, name: string, f: FetchLike = fetch): Promise<{ ok: true; assetId: string } | { ok: false; error: "auth" | "provider" }> {
  try {
    const form = new FormData();
    form.append("file", new Blob([bytes as BlobPart], { type: mime }), name);
    const r = await call(key, "/v3/assets", { method: "POST", body: form }, f);
    if (r.status === 401 || r.status === 403) return { ok: false, error: "auth" };
    const id = s((r.json["data"] as Record<string, unknown> | undefined)?.["asset_id"]);
    if (r.status === 200 && id) return { ok: true, assetId: id };
    console.error("heygen upload failed", r.status, errMsg(r.json));
    return { ok: false, error: "provider" };
  } catch {
    return { ok: false, error: "provider" };
  }
}

export type AvatarVideoSource = { kind: "avatar"; avatarId: string } | { kind: "photo"; assetId: string };
export type AvatarVoice = { kind: "heygen"; voiceId: string; professional?: boolean } | { kind: "audio"; assetId: string };

export type AvatarVideoInput = {
  source: AvatarVideoSource;
  script: string;
  voice: AvatarVoice;
  aspect: "9:16" | "16:9" | "1:1";
  resolution: "1080p" | "720p";
  captions: boolean;
  title?: string;
};

/** Чистая сборка тела POST /v3/videos (проверяется тестами). */
export function buildHeygenVideoBody(i: AvatarVideoInput): Record<string, unknown> {
  const body: Record<string, unknown> =
    i.source.kind === "avatar" ? { type: "avatar", avatar_id: i.source.avatarId } : { type: "image", image_asset_id: i.source.assetId };
  body["aspect_ratio"] = i.aspect;
  body["resolution"] = i.resolution;
  body["title"] = (i.title ?? "xReels").slice(0, 80);
  if (i.captions) body["caption"] = { file_format: "srt", style: "default" };
  if (i.voice.kind === "audio") {
    body["audio_asset_id"] = i.voice.assetId;
  } else {
    body["script"] = i.script;
    body["voice_id"] = i.voice.voiceId;
    body["voice_settings"] = {
      engine_settings: i.voice.professional ? { engine_type: "heygen_voice" } : { engine_type: "heygen_voice", model: "heygen-voice-1" },
    };
  }
  return body;
}

export async function createHeygenVideo(key: string, i: AvatarVideoInput, idem: string, f: FetchLike = fetch): Promise<{ ok: true; videoId: string } | { ok: false; error: "auth" | "credits" | "busy" | "provider"; message: string }> {
  try {
    const r = await call(key, "/v3/videos", { method: "POST", body: JSON.stringify(buildHeygenVideoBody(i)), headers: { "Idempotency-Key": idem } }, f);
    const data = (r.json["data"] ?? {}) as Record<string, unknown>;
    const id = s(data["video_id"]) ?? s(data["id"]);
    if (r.status === 200 && id) return { ok: true, videoId: id };
    const message = errMsg(r.json);
    if (r.status === 401 || r.status === 403) return { ok: false, error: "auth", message };
    if (r.status === 402 || /credit|quota|balance/i.test(message)) return { ok: false, error: "credits", message };
    if (r.status === 429) return { ok: false, error: "busy", message };
    return { ok: false, error: "provider", message };
  } catch (e) {
    return { ok: false, error: "provider", message: e instanceof Error ? e.message.slice(0, 120) : "network" };
  }
}

export type HeygenVideoState =
  | { state: "pending" }
  | { state: "ready"; url: string; thumb: string | null; duration: number | null }
  | { state: "failed"; message: string }
  | { state: "unknown" };

export async function getHeygenVideo(key: string, videoId: string, f: FetchLike = fetch): Promise<HeygenVideoState> {
  try {
    const r = await call(key, "/v3/videos/" + encodeURIComponent(videoId), { method: "GET" }, f);
    if (r.status === 404) return { state: "failed", message: "not found" };
    if (r.status !== 200) return { state: "unknown" };
    const d = (r.json["data"] ?? {}) as Record<string, unknown>;
    const st = String(d["status"] ?? "");
    if (st === "completed") {
      const url = s(d["captioned_video_url"]) ?? s(d["video_url"]);
      if (!url) return { state: "failed", message: "empty result" };
      return { state: "ready", url, thumb: s(d["thumbnail_url"]), duration: typeof d["duration"] === "number" ? (d["duration"] as number) : null };
    }
    if (st === "failed") return { state: "failed", message: String(d["failure_message"] ?? d["failure_code"] ?? "failed").slice(0, 200) };
    return { state: "pending" };
  } catch {
    return { state: "unknown" };
  }
}
