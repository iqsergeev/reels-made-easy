/** Zernio API: публикация роликов и подключение Instagram пользователя (OAuth). Только сервер. */
import { humanizeCaption } from "./humanize-text";
import { isUserProfile, userProfileKey, type ConnectChoice } from "./instagram-connect";
import { connectUrlErrorCode } from "./social-connect";
import {
  isMusicLoginError,
  normalizeAudioTrack,
  normalizeAudioTracks,
  MUSIC_ACCESS_TTL_MS,
  musicAccessFromSearch,
  type MusicAccess,
  type MusicSearchResult,
  type MusicTrack,
} from "./instagram-music";
import { normalizeTiktokCommercialTracks } from "./autopilot-music";

const BASE = "https://zernio.com/api/v1";

type Account = {
  _id?: string;
  id?: string;
  platform?: string;
  isActive?: boolean;
  enabled?: boolean;
  status?: string;
  username?: string;
  displayName?: string;
  followersCount?: number;
  profileId?: string | { _id?: string; name?: string; externalId?: string };
};
type Profile = { _id?: string; id?: string; name?: string; externalId?: string };

async function call(key: string, path: string, init?: RequestInit) {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(`Zernio ${path} ${res.status}: ${String(body["error"] ?? "")}`);
  return body;
}

/** Запрос без исключения: статус и тело, чтобы разбирать 409/402/202. */
async function request(key: string, path: string, init?: RequestInit) {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(init?.headers ?? {}) },
    signal: init?.signal ?? AbortSignal.timeout(10_000),
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, body };
}

const idOf = (x: { _id?: string; id?: string } | undefined | null) => x?._id ?? x?.id ?? "";

/** id профилей Zernio, созданных под пользователей сайта (их аккаунты не публикуют общие партии). */
async function userProfileIds(key: string): Promise<Set<string>> {
  const body = await call(key, "/profiles");
  const list = (body["profiles"] as Profile[] | undefined) ?? [];
  return new Set(list.filter(isUserProfile).map(idOf).filter(Boolean));
}

/**
 * Общий аккаунт публикации: первый активный TikTok или Instagram,
 * кроме аккаунтов, которые пользователи подключили в свои профили «reels-…».
 */
export async function firstAccount(key: string): Promise<{ id: string; platform: string } | null> {
  const body = await call(key, "/accounts?platforms=tiktok,instagram&status=connected");
  const list = (body["accounts"] as Account[] | undefined) ?? [];
  // Не смогли узнать профили пользователей — не публикуем вслепую (ошибку ловит publishOutputs).
  const personal = await userProfileIds(key);
  const acc = list.find((a) => {
    if (a.platform !== "tiktok" && a.platform !== "instagram") return false;
    if (a.isActive === false || a.enabled === false) return false;
    const profile = a.profileId;
    if (profile && typeof profile === "object" && isUserProfile(profile)) return false;
    const pid = typeof profile === "string" ? profile : idOf(profile);
    return !personal.has(pid);
  });
  const id = acc?._id ?? acc?.id;
  return acc && id ? { id, platform: acc.platform! } : null;
}

export type ZernioCreatedPost = {
  id: string;
  status: string;
  scheduledFor?: string | null;
  platforms: Array<{
    platform?: string;
    status?: string;
    platformPostUrl?: string | null;
    errorMessage?: string | null;
    scheduledFor?: string | null;
    publishedAt?: string | null;
    accountId?: string;
  }>;
};

function readPost(body: Record<string, unknown>): ZernioCreatedPost | null {
  const post = body["post"] as
    | (ZernioCreatedPost & { _id?: string; id?: string })
    | undefined;
  const id = post?._id ?? post?.id ?? "";
  if (!post || !id) return null;
  return {
    id,
    status: post.status ?? "",
    scheduledFor: post.scheduledFor ?? null,
    platforms: Array.isArray(post.platforms) ? post.platforms : [],
  };
}

export type InstagramAudioConfiguration = { audioId: string; audioVolume: number; videoVolume: number };
export type TiktokAudioConfiguration = {
  musicSoundId: string;
  musicSoundVolume: number;
  videoOriginalSoundVolume: number;
};

const MIRROR_HOST_SUFFIXES = [".trygrowig.com", ".xreels.one", ".xreels.fun"];
const MIRROR_EXACT_HOSTS = new Set(["trygrowig.com", "xreels.one", "xreels.fun"]);

function configuredStorageHosts(): Set<string> {
  const hosts = new Set<string>();
  for (const raw of [process.env["SUPABASE_URL"], process.env["VITE_SUPABASE_URL"]]) {
    if (!raw) continue;
    try {
      const h = new URL(raw).hostname.toLowerCase();
      if (h) hosts.add(h);
    } catch {
      // ignore invalid env
    }
  }
  return hosts;
}

/**
 * Нужна ли перезаливка медиафайла в CDN Zernio (media.zernio.com / Cloudflare R2).
 * Серверы Meta (Instagram/Facebook) не могут скачать медиа с российского IP (api.trygrowig.com -> ошибка 2207077).
 */
export function shouldMirrorToZernio(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
  const host = parsed.hostname.toLowerCase();
  if (
    host === "media.zernio.com" ||
    host.endsWith(".zernio.com") ||
    host.endsWith(".r2.cloudflarestorage.com")
  ) {
    return false;
  }
  if (MIRROR_EXACT_HOSTS.has(host) || MIRROR_HOST_SUFFIXES.some((s) => host.endsWith(s))) {
    return true;
  }
  if (parsed.pathname.startsWith("/storage/v1/object/") && configuredStorageHosts().has(host)) {
    return true;
  }
  return false;
}

function inferMediaMeta(sourceUrl: string, headerCt: string | null, kind: "video" | "image") {
  let rawName = "";
  try {
    const segs = new URL(sourceUrl).pathname.split("/").filter(Boolean);
    rawName = segs[segs.length - 1] ?? "";
  } catch {
    rawName = "";
  }
  const cleanName = rawName.replace(/[^\w.-]/g, "");
  const fallbackName = kind === "video" ? "reel.mp4" : "image.jpg";
  const filename = cleanName && cleanName.includes(".") ? cleanName : fallbackName;
  const lower = filename.toLowerCase();
  const parsedCt = (headerCt ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  let contentType = parsedCt && parsedCt !== "application/octet-stream" ? parsedCt : "";
  if (!contentType) {
    if (lower.endsWith(".mp4")) contentType = "video/mp4";
    else if (lower.endsWith(".mov")) contentType = "video/quicktime";
    else if (lower.endsWith(".webm")) contentType = "video/webm";
    else if (lower.endsWith(".png")) contentType = "image/png";
    else if (lower.endsWith(".webp")) contentType = "image/webp";
    else if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) contentType = "image/jpeg";
    else contentType = kind === "video" ? "video/mp4" : "image/jpeg";
  }
  return { filename, contentType };
}

/** Перезаливает медиафайл из нашего хранилища в Zernio R2 CDN (media.zernio.com) через /media/presign. */
export async function mirrorMediaToZernio(
  key: string,
  sourceUrl: string,
  kind: "video" | "image",
): Promise<string> {
  if (!shouldMirrorToZernio(sourceUrl)) return sourceUrl;
  const mediaRes = await fetch(sourceUrl, { signal: AbortSignal.timeout(60_000) });
  if (!mediaRes.ok) {
    throw new Error(`Zernio media mirror: source fetch ${mediaRes.status}`);
  }
  let bytes: ArrayBuffer | Uint8Array = await mediaRes.arrayBuffer();
  if (bytes.byteLength === 0) {
    throw new Error("Zernio media mirror: empty source file");
  }
  if (kind === "video") {
    // Последняя точка перед публикацией: даже старые сохранённые ролики уходят без скрытых метаданных.
    const { stripVideoMetadataBytes } = await import("./video-metadata-strip.server");
    bytes = stripVideoMetadataBytes(new Uint8Array(bytes), "publish-mirror");
  } else {
    // XR-META-019: обложки и картинки каруселей, сохранённые раньше, тоже уходят без C2PA и комментариев.
    const { stripImageMetadataBytes } = await import("./image-metadata-strip");
    bytes = stripImageMetadataBytes(new Uint8Array(bytes), "publish-mirror-image");
  }
  const { filename, contentType } = inferMediaMeta(
    sourceUrl,
    mediaRes.headers.get("content-type"),
    kind,
  );
  const presignRes = await fetch(`${BASE}/media/presign`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      filename,
      contentType,
      size: bytes.byteLength,
    }),
    signal: AbortSignal.timeout(20_000),
  });
  const presignBody = (await presignRes.json().catch(() => ({}))) as Record<string, unknown>;
  const uploadUrl = typeof presignBody["uploadUrl"] === "string" ? presignBody["uploadUrl"] : "";
  const publicUrl = typeof presignBody["publicUrl"] === "string" ? presignBody["publicUrl"] : "";
  if (!presignRes.ok || !uploadUrl || !publicUrl) {
    throw new Error(`Zernio /media/presign ${presignRes.status}: ${String(presignBody["error"] ?? "")}`);
  }
  const putRes = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body: bytes as BodyInit,
    signal: AbortSignal.timeout(120_000),
  });
  if (!putRes.ok) {
    throw new Error(`Zernio media upload PUT ${putRes.status}`);
  }
  return publicUrl;
}

export async function createVideoPost(
  key: string,
  p: {
    accounts: { id: string; platform: string }[];
    videoUrl: string;
    caption: string;
    scheduledFor?: string | undefined;
    idempotencyKey: string;
    /** Трек из каталога Instagram (только запись instagram, видео не меняется). */
    instagramAudio?: InstagramAudioConfiguration | undefined;
    /** Коммерческий трек TikTok (musicSoundInfo), только запись tiktok и Business-аккаунты. */
    tiktokAudio?: TiktokAudioConfiguration | undefined;
    /** Пробный ролик Instagram (Trial Reels): только запись instagram, без него - основная лента. */
    instagramTrial?: { graduationStrategy: "MANUAL" | "SS_PERFORMANCE" } | undefined;
    /** «Reels» (1.183): false - ролик только во вкладке Reels, не на основной сетке профиля (shareToFeed). */
    instagramShareToFeed?: false | undefined;
    /** Пользовательская обложка (thumbnail) ролика (0102): подписанная https-ссылка. */
    coverUrl?: string | undefined;
  },
): Promise<ZernioCreatedPost> {
  if (!p.accounts.length) throw new Error("Zernio: no accounts");
  const [videoUrl, coverUrl] = await Promise.all([
    mirrorMediaToZernio(key, p.videoUrl, "video"),
    p.coverUrl ? mirrorMediaToZernio(key, p.coverUrl, "image") : Promise.resolve(undefined),
  ]);
  // 201 - все сети приняты, 207 - часть сетей не ушла: разбор по platforms[], без общего throw.
  const res = await fetch(`${BASE}/posts`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      "Idempotency-Key": p.idempotencyKey,
    },
    body: JSON.stringify({
      // Последняя чистка перед публикацией: невидимые символы, тире, кавычки, пробелы.
      content: humanizeCaption(p.caption),
      mediaItems: [
        {
          type: "video",
          url: videoUrl,
          ...(coverUrl ? { thumbnail: coverUrl, instagramThumbnail: coverUrl } : {}),
        },
      ],
      platforms: p.accounts.map((account) => ({
        platform: account.platform,
        accountId: account.id,
        ...(account.platform === "instagram" &&
        (p.instagramAudio || p.instagramTrial || p.instagramShareToFeed === false || coverUrl)
          ? {
              platformSpecificData: {
                ...(p.instagramAudio ? { audioConfiguration: p.instagramAudio } : {}),
                ...(p.instagramShareToFeed === false ? { shareToFeed: false } : {}),
                ...(p.instagramTrial ? { trialParams: { graduationStrategy: p.instagramTrial.graduationStrategy } } : {}),
                ...(coverUrl ? { instagramThumbnail: coverUrl } : {}),
              },
            }
          : {}),
        ...(account.platform === "tiktok" && (p.tiktokAudio || coverUrl)
          ? {
              platformSpecificData: {
                ...(p.tiktokAudio
                  ? {
                      tiktokSettings: {
                        musicSoundInfo: {
                          musicSoundId: p.tiktokAudio.musicSoundId,
                          musicSoundVolume: p.tiktokAudio.musicSoundVolume,
                        },
                        videoOriginalSoundVolume: p.tiktokAudio.videoOriginalSoundVolume,
                      },
                    }
                  : {}),
                ...(coverUrl ? { videoCoverImageUrl: coverUrl } : {}),
              },
            }
          : {}),
        // Facebook: ролик выходит Reels на выбранной при подключении странице.
        ...(account.platform === "facebook" ? { platformSpecificData: { contentType: "reel" } } : {}),
      })),
      ...(p.scheduledFor ? { scheduledFor: p.scheduledFor } : { publishNow: true }),
    }),
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  const post = readPost(body);
  if ((res.status === 200 || res.status === 201 || res.status === 207) && post) return post;
  const code = typeof body["code"] === "string" ? `${body["code"]} ` : "";
  throw new Error(`Zernio /posts ${res.status}: ${code}${String(body["error"] ?? "")}`);
}

export const CAROUSEL_MIN_MEDIA_ITEMS = 1;
export const CAROUSEL_MAX_MEDIA_ITEMS = 10;

export function validateCarouselMediaUrls(imageUrls: readonly string[]): string[] {
  const cleaned = imageUrls.map((u) => (typeof u === "string" ? u.trim() : "")).filter(Boolean);
  if (cleaned.length < CAROUSEL_MIN_MEDIA_ITEMS) {
    throw new Error("Zernio: at least 1 image is required");
  }
  if (cleaned.length > CAROUSEL_MAX_MEDIA_ITEMS) {
    throw new Error(`Zernio: maximum ${CAROUSEL_MAX_MEDIA_ITEMS} images per carousel`);
  }
  for (const url of cleaned) {
    if (!/^https?:\/\//i.test(url)) {
      throw new Error("Zernio: invalid image url");
    }
  }
  return cleaned;
}

/** Публикация карусели (или одиночного изображения): массив mediaItems с type: "image". */
export async function createCarouselPost(
  key: string,
  p: {
    accounts: { id: string; platform: string }[];
    imageUrls: string[];
    caption: string;
    scheduledFor?: string | undefined;
    idempotencyKey: string;
  },
): Promise<ZernioCreatedPost> {
  if (!p.accounts.length) throw new Error("Zernio: no accounts");
  const urls = validateCarouselMediaUrls(p.imageUrls);
  const mirroredUrls = await Promise.all(urls.map((url) => mirrorMediaToZernio(key, url, "image")));
  const res = await fetch(`${BASE}/posts`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      "Idempotency-Key": p.idempotencyKey,
    },
    body: JSON.stringify({
      content: humanizeCaption(p.caption),
      mediaItems: mirroredUrls.map((url) => ({ type: "image", url })),
      platforms: p.accounts.map((account) => ({
        platform: account.platform,
        accountId: account.id,
      })),
      ...(p.scheduledFor ? { scheduledFor: p.scheduledFor } : { publishNow: true }),
    }),
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  const post = readPost(body);
  if ((res.status === 200 || res.status === 201 || res.status === 207) && post) return post;
  const code = typeof body["code"] === "string" ? `${body["code"]} ` : "";
  throw new Error(`Zernio /posts ${res.status}: ${code}${String(body["error"] ?? "")}`);
}

/** Один пост Zernio: статус по сетям и ссылка на публикацию, если она уже есть. null - если запрос не удался. */
export async function getVideoPost(key: string, postId: string): Promise<ZernioCreatedPost | null> {
  const id = postId.trim();
  if (!id) return null;
  const { status, body } = await request(key, `/posts/${encodeURIComponent(id)}`);
  if (status !== 200) return null;
  return readPost(body);
}

/** Удаляет ещё не вышедший пост (scheduled/failed). 404 считаем успехом: поста уже нет. */
export async function deleteVideoPost(key: string, postId: string): Promise<"ok" | "missing" | "rejected"> {
  const id = postId.trim();
  if (!id) return "missing";
  const { status } = await request(key, `/posts/${encodeURIComponent(id)}`, { method: "DELETE" });
  if (status === 200 || status === 204) return "ok";
  if (status === 404) return "missing";
  return "rejected";
}

export type ListedZernioPost = {
  id: string;
  status: string;
  scheduledFor: string | null;
  platforms: { platform?: string; accountId?: unknown }[];
};

/** Отложенные посты в Zernio, чтобы снять чужие или осиротевшие на том же слоте. */
export async function listScheduledVideoPosts(key: string, limit = 100): Promise<ListedZernioPost[]> {
  const size = Math.min(Math.max(limit, 1), 100);
  const { status, body } = await request(key, `/posts?status=scheduled&limit=${size}`);
  if (status !== 200) throw new Error(`Zernio /posts ${status}: ${String(body["error"] ?? "")}`);
  const posts = (body["posts"] as Record<string, unknown>[] | undefined) ?? [];
  const out: ListedZernioPost[] = [];
  for (const post of posts) {
    const id = String(post["_id"] ?? post["id"] ?? "").trim();
    if (!id) continue;
    out.push({
      id,
      status: String(post["status"] ?? ""),
      scheduledFor: typeof post["scheduledFor"] === "string" ? post["scheduledFor"] : null,
      platforms: Array.isArray(post["platforms"]) ? (post["platforms"] as ListedZernioPost["platforms"]) : [],
    });
  }
  return out;
}

/**
 * Профиль Zernio пользователя.
 * - Ключ пользователя (его собственный аккаунт Zernio): берём первый профиль его аккаунта, а если профилей нет -
 *   создаём один «xReels» в ЕГО аккаунте. В общем аккаунте сайта ничего не создаётся.
 * - Общий ключ сайта (только владелец): профиль «reels-<id>» только ищем; новые профили в аккаунте сайта не создаём.
 */
export async function ensureUserProfile(key: string, userId: string): Promise<string> {
  const platform = Boolean(process.env["ZERNIO_API_KEY"]) && key === process.env["ZERNIO_API_KEY"];
  if (platform) {
    const name = userProfileKey(userId);
    const found = await request(key, `/profiles?externalId=${encodeURIComponent(name)}`);
    const list = (found.body["profiles"] as Profile[] | undefined) ?? [];
    const existing = list.find((p) => p.externalId === name || p.name === name);
    if (existing && idOf(existing)) return idOf(existing);
    throw new Error("Zernio profile: в общем аккаунте профиль пользователя не создаётся");
  }
  const own = await request(key, "/profiles");
  if (own.status >= 300) throw new Error(`Zernio profiles ${own.status}`);
  const profiles = (own.body["profiles"] as Profile[] | undefined) ?? [];
  const first = profiles.find((p) => idOf(p));
  if (first) return idOf(first);
  const created = await request(key, "/profiles", {
    method: "POST",
    headers: { "Idempotency-Key": `profile-xreels-${userId}` },
    body: JSON.stringify({ name: "xReels", description: "xReels: автопостинг" }),
  });
  if (created.status === 409) {
    const details = created.body["details"] as { existingProfileId?: string } | undefined;
    if (details?.existingProfileId) return details.existingProfileId;
  }
  const id = idOf(created.body["profile"] as Profile | undefined);
  if (created.status >= 300 || !id) throw new Error(`Zernio profile ${created.status}: ${String(created.body["error"] ?? "")}`);
  return id;
}

/**
 * Ссылка на OAuth Instagram или Facebook: headless=true, чтобы сразу открыть вход
 * самой сети (без экрана Zernio). После входа человек возвращается на redirectUrl.
 * loginMethod=facebook_login - вход через Facebook (страница с привязанным Instagram).
 * Выбор страницы или аккаунта показываем сами. Нужен для музыки из каталога Instagram.
 */
/** Отказ Zernio выдать ссылку подключения: limit - лимит аккаунтов или тариф сервиса публикации. */
export class ConnectUrlError extends Error {
  constructor(public readonly code: "limit" | "unavailable") {
    super(`Zernio connect url: ${code}`);
  }
}

/** Заголовки одноразовых токенов headless-подключения. В логи не пишем. */
function connectTokenHeaders(tempToken: string, connectToken?: string): Record<string, string> {
  const headers: Record<string, string> = { "X-Temp-Token": tempToken };
  if (connectToken) headers["X-Connect-Token"] = connectToken;
  return headers;
}

/** Ссылка OAuth: сразу на вход Instagram или Facebook, выбор страницы - на нашем экране. */
export async function connectUrl(
  key: string,
  platform: "instagram" | "facebook" | "tiktok",
  profileId: string,
  redirectUrl: string,
  loginMethod: "instagram" | "facebook" = "instagram",
  /** «Подключить ещё»: Instagram заново спрашивает логин, чтобы зайти в другой аккаунт. */
  another = false,
): Promise<string> {
  // TikTok - обычный поток: выбирать нечего, Zernio сразу возвращает connected=tiktok&accountId=….
  const q = new URLSearchParams({ profileId, redirect_url: redirectUrl, headless: platform === "tiktok" ? "false" : "true" });
  if (platform === "instagram" && loginMethod === "facebook") q.set("loginMethod", "facebook_login");
  if (platform === "instagram" && another && loginMethod !== "facebook") q.set("forceReauth", "true");
  const { status, body } = await request(key, `/connect/${platform}?${q.toString()}`);
  if (status !== 200) throw new ConnectUrlError(connectUrlErrorCode(status, body));
  const url = body["authUrl"];
  if (typeof url !== "string" || !/^https:\/\//.test(url)) throw new ConnectUrlError("unavailable");
  return url;
}

export type { ConnectChoice };

export type ConnectSelectError = "no_pages" | "expired" | "mismatch" | "unavailable";

function connectSelectError(status: number, body: Record<string, unknown>): ConnectSelectError {
  const code = String(body["code"] ?? body["error"] ?? "").toLowerCase();
  if (
    status === 400 &&
    /expired|invalid.?token|temp.?token|connect.?token|missing/.test(code + String(body["error"] ?? ""))
  )
    return "expired";
  if (/no_facebook_pages|no_pages|platform_requires_destination/.test(code)) return "no_pages";
  if (/account_mismatch|reconnect_account_mismatch/.test(code)) return "mismatch";
  if (status === 400 || status === 401 || status === 403) return "expired";
  return "unavailable";
}

function asChoice(raw: Record<string, unknown>): ConnectChoice | null {
  const id = String(raw["id"] ?? "").trim();
  if (!id) return null;
  const ig = raw["instagram_business_account"];
  const igUsername =
    ig && typeof ig === "object" ? String((ig as Record<string, unknown>)["username"] ?? "").replace(/^@/, "") : "";
  const name = String(raw["name"] ?? "").trim() || igUsername || id;
  const username = String(raw["username"] ?? "").replace(/^@/, "");
  return {
    id,
    name,
    username,
    ...(igUsername ? { instagramUsername: igUsername } : {}),
  };
}

/** Список страниц или аккаунтов после headless-OAuth. Токены страниц в ответ не включаем. */
export async function listConnectChoices(
  key: string,
  p: {
    platform: "instagram" | "facebook";
    profileId: string;
    tempToken: string;
    connectToken?: string;
  },
): Promise<{ ok: true; pages: ConnectChoice[] } | { ok: false; error: ConnectSelectError }> {
  const path = p.platform === "facebook" ? "facebook/select-page" : "instagram/select-account";
  const q = new URLSearchParams({ profileId: p.profileId });
  try {
    const { status, body } = await request(key, `/connect/${path}?${q.toString()}`, {
      headers: connectTokenHeaders(p.tempToken, p.connectToken),
    });
    if (status !== 200) return { ok: false, error: connectSelectError(status, body) };
    const list = Array.isArray(body["pages"]) ? (body["pages"] as Record<string, unknown>[]) : [];
    const pages = list.map(asChoice).filter((x): x is ConnectChoice => x !== null);
    return { ok: true, pages };
  } catch {
    return { ok: false, error: "unavailable" };
  }
}

type AccountPayload = {
  accountId?: unknown;
  username?: unknown;
  displayName?: unknown;
  selectedPageName?: unknown;
};

/** Завершает headless-подключение выбранной страницей или аккаунтом. */
export async function selectConnectChoice(
  key: string,
  p: {
    platform: "instagram" | "facebook";
    profileId: string;
    pageId: string;
    tempToken: string;
    connectToken?: string;
    userProfile?: Record<string, unknown> | null;
    scopes?: string | null;
    redirectUrl: string;
  },
): Promise<{ ok: true; accountId: string; username: string } | { ok: false; error: ConnectSelectError }> {
  const path = p.platform === "facebook" ? "facebook/select-page" : "instagram/select-account";
  const body: Record<string, unknown> = {
    profileId: p.profileId,
    pageId: p.pageId,
    tempToken: p.tempToken,
    redirect_url: p.redirectUrl,
  };
  if (p.platform === "facebook") body["userProfile"] = p.userProfile && typeof p.userProfile === "object" ? p.userProfile : {};
  if (p.scopes) body["scopes"] = p.scopes;
  try {
    const res = await request(key, `/connect/${path}`, {
      method: "POST",
      headers: connectTokenHeaders(p.tempToken, p.connectToken),
      body: JSON.stringify(body),
    });
    if (res.status !== 200) return { ok: false, error: connectSelectError(res.status, res.body) };
    const account = (res.body["account"] ?? {}) as AccountPayload;
    const accountId = String(account.accountId ?? "").trim();
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(accountId)) return { ok: false, error: "unavailable" };
    const username = String(
      (p.platform === "facebook" ? account.selectedPageName ?? account.displayName ?? account.username : account.username) ??
        "",
    )
      .replace(/^@/, "")
      .trim();
    return { ok: true, accountId, username };
  } catch {
    return { ok: false, error: "unavailable" };
  }
}

export async function instagramConnectUrl(
  key: string,
  profileId: string,
  redirectUrl: string,
  loginMethod: "instagram" | "facebook" = "instagram",
): Promise<string> {
  return connectUrl(key, "instagram", profileId, redirectUrl, loginMethod);
}

export type InstagramAccount = { id: string; username: string; displayName: string; followers: number | null };

/** Аккаунты платформы в профиле пользователя (только те, что действительно лежат в этом профиле). */
async function profileAccounts(key: string, profileId: string, platform: string): Promise<Account[]> {
  const q = new URLSearchParams({ profileId, platform });
  const body = await call(key, `/accounts?${q.toString()}`);
  const list = (body["accounts"] as Account[] | undefined) ?? [];
  return list.filter((a) => {
    if (a.platform !== platform) return false;
    const pid = typeof a.profileId === "string" ? a.profileId : idOf(a.profileId);
    return !pid || pid === profileId;
  });
}

const toAccount = (acc: Account): InstagramAccount => ({
  id: idOf(acc),
  username: String(acc.username ?? "").replace(/^@/, ""),
  displayName: String(acc.displayName ?? ""),
  followers: typeof acc.followersCount === "number" ? acc.followersCount : null,
});

/**
 * Синхронизация списка «Аккаунты»: все аккаунты TikTok в профиле пользователя (только чтение, по его ключу).
 * Неактивные и отключённые аккаунты пропускаем.
 */
export async function profileTiktokAccounts(key: string, profileId: string): Promise<InstagramAccount[]> {
  return (await profileAccounts(key, profileId, "tiktok"))
    .filter((a) => a.isActive !== false && a.enabled !== false)
    .map(toAccount)
    .filter((a) => a.id);
}

/** «Разбор аккаунта»: все аккаунты Instagram в профиле (по ключу самого пользователя). */
export async function profileInstagramAccounts(key: string, profileId: string): Promise<InstagramAccount[]> {
  return (await profileAccounts(key, profileId, "instagram")).map(toAccount).filter((a) => a.id);
}

/**
 * «Разбор аккаунта»: ссылка подключения Instagram обычным потоком (headless=false) - сервис сам показывает
 * выбор аккаунта и возвращает на redirectUrl с connected=instagram&accountId=…
 */
export async function analysisConnectUrl(key: string, profileId: string, redirectUrl: string): Promise<string> {
  const q = new URLSearchParams({ profileId, redirect_url: redirectUrl, headless: "false" });
  const { status, body } = await request(key, "/connect/instagram?" + q.toString());
  if (status !== 200) throw new ConnectUrlError(connectUrlErrorCode(status, body));
  const url = body["authUrl"];
  if (typeof url !== "string" || !/^https:\/\//.test(url)) throw new ConnectUrlError("unavailable");
  return url;
}

/** «Разбор аккаунта»: подписчики по дням (GET /v1/accounts/follower-stats). null - нет данных или нет доступа. */
export async function followerStats(key: string, accountId: string, fromDate: string): Promise<unknown> {
  const q = new URLSearchParams({ accountIds: accountId, fromDate, granularity: "daily" });
  const { status, body } = await request(key, "/accounts/follower-stats?" + q.toString(), { signal: AbortSignal.timeout(15_000) });
  return status === 200 ? body : null;
}

/** Аккаунт платформы в профиле пользователя. null - если такого id в его профиле нет. */
export async function profileAccount(
  key: string,
  profileId: string,
  accountId: string,
  platform: "instagram" | "facebook" | "tiktok",
): Promise<InstagramAccount | null> {
  const acc = (await profileAccounts(key, profileId, platform)).find((a) => idOf(a) === accountId);
  return acc ? toAccount(acc) : null;
}

/** Аккаунт Instagram в профиле пользователя. null — если такого id в его профиле нет. */
export async function profileInstagramAccount(
  key: string,
  profileId: string,
  accountId: string,
): Promise<InstagramAccount | null> {
  return profileAccount(key, profileId, accountId, "instagram");
}

/** Единственный аккаунт платформы в профиле (для «уже подключён»). Несколько или ни одного - null. */
export async function onlyProfileAccount(
  key: string,
  profileId: string,
  platform: "instagram" | "facebook",
): Promise<InstagramAccount | null> {
  const list = await profileAccounts(key, profileId, platform);
  return list.length === 1 ? toAccount(list[0]!) : null;
}

/**
 * Отключает аккаунт в Zernio (DELETE /v1/accounts/{id}), только если он лежит в профиле пользователя.
 * not_in_profile - в его профиле такого аккаунта нет (удалять нечего и чужое не трогаем).
 * 404 на удалении - аккаунт уже отключён, считаем успехом.
 */
export async function disconnectProfileAccount(
  key: string,
  profileId: string,
  accountId: string,
  platform: "instagram" | "facebook" | "tiktok",
): Promise<"ok" | "not_in_profile" | "failed"> {
  let mine: InstagramAccount | null;
  try {
    mine = await profileAccount(key, profileId, accountId, platform);
  } catch {
    return "failed";
  }
  if (!mine) return "not_in_profile";
  try {
    const { status } = await request(key, `/accounts/${encodeURIComponent(accountId)}`, { method: "DELETE" });
    if (status === 200 || status === 204 || status === 404) return "ok";
    return "failed";
  } catch {
    return "failed";
  }
}

/**
 * Подписи последних постов (внешние посты, синхронизированные Zernio).
 * Сразу после подключения синхронизации ещё нет (202) или нет аналитики (402) — тогда [].
 */
export async function externalCaptions(key: string, accountId: string, limit = 20): Promise<string[]> {
  const q = new URLSearchParams({ accountId, source: "external", limit: String(limit) });
  const { status, body } = await request(key, `/analytics?${q.toString()}`);
  if (status !== 200) return [];
  const posts = (body["posts"] as Array<{ content?: unknown }> | undefined) ?? [];
  return posts.map((p) => (typeof p.content === "string" ? p.content : "")).filter(Boolean).slice(0, limit);
}

/**
 * «Разбор аккаунта»: страница постов аккаунта с метриками (GET /v1/analytics?accountId=, список).
 * Статус наружу: 402/403 - аналитика не подключена, 202 - ещё синхронизируется.
 */
export async function listAccountAnalytics(
  key: string,
  accountId: string,
  opts: { page: number; limit: number; fromDate: string },
): Promise<{ status: number; body: Record<string, unknown> }> {
  const q = new URLSearchParams({
    accountId,
    page: String(opts.page),
    limit: String(opts.limit),
    fromDate: opts.fromDate,
    sortBy: "date",
    order: "desc",
  });
  return request(key, "/analytics?" + q.toString(), { signal: AbortSignal.timeout(20_000) });
}

/** Демография подписчиков (нужно 100+ подписчиков, данные с задержкой до 48 ч). null — если нет. */
export async function instagramDemographics(key: string, accountId: string): Promise<unknown> {
  const q = new URLSearchParams({ accountId });
  const { status, body } = await request(key, `/analytics/instagram/demographics?${q.toString()}`);
  return status === 200 ? body : null;
}

function musicError(status: number, body: Record<string, unknown>): "facebook_login" | "key" | "unavailable" {
  if (isMusicLoginError(String(body["code"] ?? "")) || isMusicLoginError(String(body["error"] ?? ""))) return "facebook_login";
  if (status === 401) return "key";
  return "unavailable";
}

/** Каталог музыки Instagram: тренды без q или поиск по q. Только аккаунты со входом через Facebook. */
export async function searchInstagramAudio(key: string, accountId: string, q = ""): Promise<MusicSearchResult> {
  const query = new URLSearchParams({ audioType: "music" });
  const term = q.trim();
  if (term) query.set("q", term);
  try {
    const { status, body } = await request(key, `/accounts/${encodeURIComponent(accountId)}/instagram/audio?${query.toString()}`);
    if (status !== 200) return { ok: false, error: musicError(status, body) };
    return { ok: true, tracks: normalizeAudioTracks(body) };
  } catch {
    return { ok: false, error: "unavailable" };
  }
}

/**
 * Тренды коммерческой библиотеки TikTok. 200 с треками - аккаунт умеет musicSoundInfo
 * (подключение через TikTok for Business). Иначе unsupported: в публикацию трек не ставим.
 */
export async function listTiktokCommercialMusic(
  key: string,
  accountId: string,
): Promise<
  | { ok: true; tracks: { id: string; name: string; artist: string }[] }
  | { ok: false; error: "unsupported" | "key" | "unavailable" }
> {
  try {
    const { status, body } = await request(
      key,
      `/accounts/${encodeURIComponent(accountId)}/tiktok/commercial-music`,
    );
    if (status === 200) return { ok: true, tracks: normalizeTiktokCommercialTracks(body) };
    if (status === 401) return { ok: false, error: "key" };
    if (status === 400 || status === 403 || status === 404) return { ok: false, error: "unsupported" };
    return { ok: false, error: "unavailable" };
  } catch {
    return { ok: false, error: "unavailable" };
  }
}

/**
 * Перепроверка трека перед публикацией (и свежая ссылка на превью).
 * missing - трек больше недоступен (404 или пустой ответ).
 */
export async function getInstagramAudio(
  key: string,
  accountId: string,
  audioId: string,
): Promise<{ ok: true; track: MusicTrack } | { ok: false; error: "facebook_login" | "missing" | "key" | "unavailable" }> {
  try {
    const { status, body } = await request(
      key,
      `/accounts/${encodeURIComponent(accountId)}/instagram/audio/${encodeURIComponent(audioId)}`,
    );
    if (status !== 200) {
      const error = musicError(status, body);
      if (error === "facebook_login" || error === "key") return { ok: false, error };
      if (status === 400 || status === 404 || status === 410) return { ok: false, error: "missing" };
      return { ok: false, error: "unavailable" };
    }
    const track = normalizeAudioTrack(body["audio"] ?? body);
    return track ? { ok: true, track } : { ok: false, error: "missing" };
  } catch {
    return { ok: false, error: "unavailable" };
  }
}

/**
 * Проба каталога музыки: доступна ли музыка аккаунту. Кэш в памяти воркера на 30 минут
 * (только однозначные ответы), чтобы «Профиль» не дёргал Zernio на каждом открытии.
 */
const musicAccessCache = new Map<string, { value: MusicAccess; at: number }>();

export async function probeInstagramMusic(
  key: string,
  accountId: string,
  opts: { now?: number; fresh?: boolean } = {},
): Promise<MusicAccess | null> {
  const now = opts.now ?? Date.now();
  const hit = musicAccessCache.get(accountId);
  if (!opts.fresh && hit && now - hit.at < MUSIC_ACCESS_TTL_MS) return hit.value;
  const value = musicAccessFromSearch(await searchInstagramAudio(key, accountId));
  if (value) musicAccessCache.set(accountId, { value, at: now });
  else musicAccessCache.delete(accountId);
  return value;
}

/** Для тестов. */
export function clearMusicAccessCache() {
  musicAccessCache.clear();
}

/* ---------- «Статистика»: метрики постов ---------- */

export type ZernioSourceState = "ok" | "pending" | "not_connected" | "unavailable";

/** Опубликованный пост Zernio: подпись и id поста в каждой соцсети. null - поста нет или сбой. */
export async function getPostDetails(
  key: string,
  postId: string,
): Promise<{
  content: string;
  platforms: Array<{ platform: string; platformPostId: string; accountId: string }>;
} | null> {
  const { status, body } = await request(key, `/posts/${encodeURIComponent(postId)}`);
  if (status !== 200) return null;
  const post = (body["post"] ?? body) as { content?: unknown; platforms?: unknown };
  const list = Array.isArray(post.platforms)
    ? (post.platforms as Array<Record<string, unknown>>)
    : [];
  return {
    content: typeof post.content === "string" ? post.content : "",
    platforms: list.map((p) => {
      const acc = p["accountId"];
      const accountId =
        typeof acc === "string"
          ? acc
          : acc && typeof acc === "object"
            ? String((acc as { _id?: unknown })._id ?? "")
            : "";
      return {
        platform: String(p["platform"] ?? ""),
        platformPostId: String(p["platformPostId"] ?? ""),
        accountId,
      };
    }),
  };
}

export type ZernioPostMetrics = {
  views: number | null;
  comments: number | null;
  completionRate: number | null;
  avgWatchMs: number | null;
};

const num = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;

/** Состояние ответа Zernio для метрик: 402/403 - пакет не подключён, 202 - ещё синхронизируется. */
export function zernioMetricsState(
  status: number,
  body: Record<string, unknown>,
): ZernioSourceState {
  if (status === 200) return "ok";
  if (status === 202) return "pending";
  const code = String(body["code"] ?? "");
  if (
    status === 402 ||
    code === "analytics_addon_required" ||
    code === "INBOX_REQUIRED" ||
    body["requiresAddon"] === true
  )
    return "not_connected";
  return "unavailable";
}

/** Метрики поста по соцсетям из GET /v1/analytics?postId= (нужен пакет Analytics). */
export async function getPostMetrics(
  key: string,
  postId: string,
): Promise<{ state: ZernioSourceState; byPlatform: Map<string, ZernioPostMetrics> }> {
  const byPlatform = new Map<string, ZernioPostMetrics>();
  let res: { status: number; body: Record<string, unknown> };
  try {
    res = await request(key, `/analytics?postId=${encodeURIComponent(postId)}`);
  } catch {
    return { state: "unavailable", byPlatform };
  }
  const state = zernioMetricsState(res.status, res.body);
  if (state !== "ok") return { state, byPlatform };
  const list = Array.isArray(res.body["platformAnalytics"])
    ? (res.body["platformAnalytics"] as Array<Record<string, unknown>>)
    : [];
  for (const p of list) {
    const a = (p["analytics"] ?? {}) as Record<string, unknown>;
    const rate = num(a["completionRate"]);
    byPlatform.set(String(p["platform"] ?? ""), {
      views: num(a["views"]),
      comments: num(a["comments"]),
      completionRate: rate !== null && rate > 0 && rate <= 1 ? rate : null,
      avgWatchMs: num(a["igReelsAvgWatchTime"]) || null,
    });
  }
  return { state, byPlatform };
}

/** Тексты комментариев поста из GET /v1/inbox/comments (нужен Inbox). Не больше maxPages страниц по 100. */
export async function getPostCommentTexts(
  key: string,
  platformPostId: string,
  accountId: string,
  maxPages = 3,
): Promise<{ state: ZernioSourceState; texts: string[] }> {
  const texts: string[] = [];
  let cursor = "";
  for (let page = 0; page < maxPages; page++) {
    const q = new URLSearchParams({ accountId, limit: "100" });
    if (cursor) q.set("cursor", cursor);
    let res: { status: number; body: Record<string, unknown> };
    try {
      res = await request(
        key,
        `/inbox/comments/${encodeURIComponent(platformPostId)}?${q.toString()}`,
      );
    } catch {
      return { state: page ? "ok" : "unavailable", texts };
    }
    if (res.status !== 200) {
      if (page) break;
      const code = String(res.body["code"] ?? "");
      if (res.status === 400 && code === "PLATFORM_LIMITATION")
        return { state: "unavailable", texts };
      return { state: zernioMetricsState(res.status, res.body), texts };
    }
    const list = Array.isArray(res.body["comments"])
      ? (res.body["comments"] as Array<Record<string, unknown>>)
      : [];
    // Комментарии самого автора (ответы подписчикам) не считаем.
    const push = (c: Record<string, unknown>) => {
      const from = (c["from"] ?? {}) as { isOwner?: unknown };
      if (from.isOwner === true) return;
      const text = c["message"] ?? c["text"];
      if (typeof text === "string") texts.push(text);
    };
    for (const c of list) {
      push(c);
      const replies = Array.isArray(c["replies"])
        ? (c["replies"] as Array<Record<string, unknown>>)
        : [];
      for (const r of replies) push(r);
    }
    const pag = (res.body["pagination"] ?? {}) as {
      hasMore?: unknown;
      cursor?: unknown;
      nextCursor?: unknown;
    };
    const next =
      typeof pag.cursor === "string"
        ? pag.cursor
        : typeof pag.nextCursor === "string"
          ? pag.nextCursor
          : "";
    if (!pag.hasMore || !next) break;
    cursor = next;
  }
  return { state: "ok", texts };
}
