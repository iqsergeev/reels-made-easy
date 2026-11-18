/**
 * Музыка из каталога Instagram для Reels (Zernio audioConfiguration): чистые помощники без сети.
 * Каталог и прикрепление трека работают только у аккаунтов, подключённых через вход Facebook.
 */

export type MusicTrack = {
  audioId: string;
  title: string;
  artist: string;
  durationMs: number | null;
  /** Превью от Meta, живёт около 1,5 суток. Только https. Часто null - тогда есть instagramUrl. */
  previewUrl: string | null;
  /** Страница звука в Instagram (onPlatformAudioPreviewLink) - послушать там, если превью нет. */
  instagramUrl: string | null;
};

export type MusicSearchError =
  "facebook_login" | "no_account" | "not_configured" | "key" | "unavailable";

export type MusicSearchResult =
  { ok: true; tracks: MusicTrack[] } | { ok: false; error: MusicSearchError };

/** Выбор в окне «Опубликовать». keepVideoSound=false - звук ролика выключаем, играет только трек. */
export type MusicChoice = {
  audioId: string;
  title: string;
  artist: string;
  keepVideoSound: boolean;
};

/** Что окно публикации умеет делать с музыкой: искать треки и переподключать Instagram через Facebook. */
export type InstagramMusicApi = {
  search: (q: string) => Promise<MusicSearchResult>;
  reconnectFacebook: () => void;
};

/** id трека Meta - строка цифр. */
export const AUDIO_ID_RE = /^\d{1,40}$/;
export const MUSIC_QUERY_MAX = 100;

/** Музыка тише звука ролика: голос и звук подложки остаются слышны. */
export const MUSIC_VOLUME_WITH_VIDEO = 50;
export const VIDEO_VOLUME_WITH_MUSIC = 100;

export function audioConfiguration(choice: Pick<MusicChoice, "audioId" | "keepVideoSound">) {
  return choice.keepVideoSound
    ? {
        audioId: choice.audioId,
        audioVolume: MUSIC_VOLUME_WITH_VIDEO,
        videoVolume: VIDEO_VOLUME_WITH_MUSIC,
      }
    : { audioId: choice.audioId, audioVolume: 100, videoVolume: 0 };
}

const text = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export function normalizeAudioTrack(raw: unknown): MusicTrack | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const audioId = typeof r["audioId"] === "number" ? String(r["audioId"]) : text(r["audioId"], 40);
  if (!AUDIO_ID_RE.test(audioId)) return null;
  const artist =
    text(r["displayArtist"]) ||
    (text(r["igUsername"]) ? `@${text(r["igUsername"]).replace(/^@/, "")}` : "");
  const url = text(r["downloadUrl"], 2000);
  const rawDuration = r["durationInMs"];
  const duration = typeof rawDuration === "string" && /^\d+$/.test(rawDuration.trim()) ? Number(rawDuration) : rawDuration;
  return {
    audioId,
    title: text(r["title"]) || "Без названия",
    artist,
    durationMs:
      typeof duration === "number" && Number.isFinite(duration) && duration > 0
        ? Math.round(duration)
        : null,
    previewUrl: /^https:\/\//.test(url) ? url : null,
    instagramUrl: instagramAudioLink(r["onPlatformAudioPreviewLink"]),
  };
}

export function normalizeAudioTracks(raw: unknown): MusicTrack[] {
  const list = raw && typeof raw === "object" ? (raw as { audio?: unknown }).audio : null;
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const tracks: MusicTrack[] = [];
  for (const item of list) {
    const track = normalizeAudioTrack(item);
    if (!track || seen.has(track.audioId)) continue;
    seen.add(track.audioId);
    tracks.push(track);
  }
  return tracks.slice(0, 50);
}

/** 1:05 из миллисекунд. */
export function formatTrackDuration(ms: number | null): string {
  if (!ms) return "";
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/**
 * Доступна ли музыка из каталога Instagram этому аккаунту. Определяем пробным запросом
 * каталога (GET …/instagram/audio): права токена не годятся - после переподключения
 * через Facebook Zernio обновляет тот же аккаунт и права остаются instagram_business_*.
 * available - каталог ответил 200; needs_facebook - 400 instagram_audio_requires_facebook_login;
 * null - другой сбой: ничего не показываем, чтобы не дать неверную подсказку.
 */
export type MusicAccess = "available" | "needs_facebook";

/** Сколько держим ответ пробы (на сервере и в sessionStorage браузера). */
export const MUSIC_ACCESS_TTL_MS = 30 * 60 * 1000;

export function musicAccessFromSearch(res: MusicSearchResult): MusicAccess | null {
  if (res.ok) return "available";
  return res.error === "facebook_login" ? "needs_facebook" : null;
}

const ACCESS_KEY = "hr-ig-music:";

/** Ответ пробы из sessionStorage для этого @username, если он свежий. */
export function readCachedMusicAccess(
  storage: Pick<Storage, "getItem"> | null | undefined,
  username: string,
  now = Date.now(),
): MusicAccess | null {
  try {
    const raw = storage?.getItem(ACCESS_KEY + username.toLowerCase());
    if (!raw) return null;
    const v = JSON.parse(raw) as { access?: unknown; at?: unknown };
    if (v.access !== "available" && v.access !== "needs_facebook") return null;
    if (typeof v.at !== "number" || now - v.at >= MUSIC_ACCESS_TTL_MS || v.at > now) return null;
    return v.access;
  } catch {
    return null;
  }
}

export function writeCachedMusicAccess(
  storage: Pick<Storage, "setItem" | "removeItem"> | null | undefined,
  username: string,
  access: MusicAccess | null,
  now = Date.now(),
) {
  try {
    const key = ACCESS_KEY + username.toLowerCase();
    if (access) storage?.setItem(key, JSON.stringify({ access, at: now }));
    else storage?.removeItem(key);
  } catch {
    // sessionStorage недоступен - просто без кэша.
  }
}

/** Ссылка на звук в Instagram - только instagram.com по https. */
export function instagramAudioLink(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && /(^|\.)instagram\.com$/i.test(url.hostname) ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Ошибка Zernio про музыку: аккаунт подключён через вход Instagram. */
export function isMusicLoginError(raw: unknown): boolean {
  const t = typeof raw === "string" ? raw : raw instanceof Error ? raw.message : "";
  return /instagram_audio_requires_facebook_login|audio catalog requires an account connected via facebook/i.test(
    t,
  );
}
