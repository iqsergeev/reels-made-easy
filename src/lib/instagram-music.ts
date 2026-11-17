/**
 * Музыка из каталога Instagram для Reels (Zernio audioConfiguration): чистые помощники без сети.
 * Каталог и прикрепление трека работают только у аккаунтов, подключённых через вход Facebook.
 */

export type MusicTrack = {
  audioId: string;
  title: string;
  artist: string;
  durationMs: number | null;
  /** Превью от Meta, живёт около 1,5 суток. Только https. */
  previewUrl: string | null;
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

export type InstagramLoginMethod = "instagram" | "facebook" | "unknown";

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
  const duration = r["durationInMs"];
  return {
    audioId,
    title: text(r["title"]) || "Без названия",
    artist,
    durationMs:
      typeof duration === "number" && Number.isFinite(duration) && duration > 0
        ? Math.round(duration)
        : null,
    previewUrl: /^https:\/\//.test(url) ? url : null,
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
 * Как подключён Instagram в Zernio. Zernio не отдаёт способ входа отдельным полем:
 * права instagram_business_* выдаёт только вход через Instagram, а у входа через Facebook
 * права вида instagram_content_publish / pages_* и id аккаунта 17841…
 */
export function instagramLoginMethod(account: {
  permissions?: unknown;
  metadata?: unknown;
  platformUserId?: unknown;
}): InstagramLoginMethod {
  const scopes = new Set<string>();
  for (const list of [
    account.permissions,
    (account.metadata as { scope?: unknown } | null | undefined)?.scope,
  ]) {
    if (Array.isArray(list)) for (const s of list) if (typeof s === "string") scopes.add(s);
  }
  const all = [...scopes];
  if (all.some((s) => s.startsWith("instagram_business_"))) return "instagram";
  if (
    all.some(
      (s) => s.startsWith("pages_") || s === "instagram_basic" || s === "instagram_content_publish",
    )
  )
    return "facebook";
  if (typeof account.platformUserId === "string" && /^17841\d+$/.test(account.platformUserId))
    return "facebook";
  return "unknown";
}

/** Ошибка Zernio про музыку: аккаунт подключён через вход Instagram. */
export function isMusicLoginError(raw: unknown): boolean {
  const t = typeof raw === "string" ? raw : raw instanceof Error ? raw.message : "";
  return /instagram_audio_requires_facebook_login|audio catalog requires an account connected via facebook/i.test(
    t,
  );
}
