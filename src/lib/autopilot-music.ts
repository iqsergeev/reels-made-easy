/**
 * Музыка автопилота «Роликов с заголовками»: режим на пользователя и сборка
 * audioConfiguration / musicSoundInfo. Чистые помощники без сети.
 */
import {
  AUDIO_ID_RE,
  MUSIC_VOLUME_WITH_VIDEO,
  VIDEO_VOLUME_WITH_MUSIC,
  audioConfiguration,
  type MusicChoice,
} from "./instagram-music";

export const AUTOPILOT_MUSIC_MODES = ["trending", "custom", "none"] as const;
export type AutopilotMusicMode = (typeof AUTOPILOT_MUSIC_MODES)[number];

export type AutopilotMusicTrack = {
  audioId: string;
  title: string;
  artist: string;
};

export type AutopilotMusicSetting = {
  mode: AutopilotMusicMode;
  keepVideoSound: boolean;
  track: AutopilotMusicTrack | null;
};

/** По умолчанию трендовая музыка; звук ролика не оставляем (музыка 100, видео 0). */
export const DEFAULT_AUTOPILOT_MUSIC: AutopilotMusicSetting = {
  mode: "trending",
  keepVideoSound: false,
  track: null,
};

export function parseAutopilotMusicMode(raw: unknown): AutopilotMusicMode {
  return raw === "custom" || raw === "none" ? raw : "trending";
}

export function parseAutopilotMusicTrack(row: {
  autopilot_music_audio_id?: unknown;
  autopilot_music_title?: unknown;
  autopilot_music_artist?: unknown;
} | null | undefined): AutopilotMusicTrack | null {
  const audioId = typeof row?.autopilot_music_audio_id === "string" ? row.autopilot_music_audio_id.trim() : "";
  if (!AUDIO_ID_RE.test(audioId)) return null;
  const title = typeof row?.autopilot_music_title === "string" ? row.autopilot_music_title.trim().slice(0, 200) : "";
  const artist = typeof row?.autopilot_music_artist === "string" ? row.autopilot_music_artist.trim().slice(0, 200) : "";
  return { audioId, title: title || "Без названия", artist };
}

export function parseAutopilotMusicSetting(
  row: {
    autopilot_music_mode?: unknown;
    autopilot_music_keep_video_sound?: unknown;
    autopilot_music_audio_id?: unknown;
    autopilot_music_title?: unknown;
    autopilot_music_artist?: unknown;
  } | null | undefined,
): AutopilotMusicSetting {
  if (!row) return DEFAULT_AUTOPILOT_MUSIC;
  return {
    mode: parseAutopilotMusicMode(row.autopilot_music_mode),
    keepVideoSound: row.autopilot_music_keep_video_sound === true,
    track: parseAutopilotMusicTrack(row),
  };
}

export function musicChoiceFromSetting(setting: AutopilotMusicSetting): MusicChoice | null {
  if (!setting.track) return null;
  return { ...setting.track, keepVideoSound: setting.keepVideoSound };
}

/** Трек Instagram для публикации: «мой трек» или выбранный тренд. */
export function instagramAudioFromChoice(
  choice: Pick<MusicChoice, "audioId" | "keepVideoSound"> | null | undefined,
) {
  if (!choice || !AUDIO_ID_RE.test(choice.audioId)) return undefined;
  return audioConfiguration(choice);
}

/** Громкости коммерческого трека TikTok. По умолчанию видео не глушим. */
export function tiktokSoundVolumes(keepVideoSound: boolean) {
  return keepVideoSound
    ? { musicSoundVolume: MUSIC_VOLUME_WITH_VIDEO, videoOriginalSoundVolume: VIDEO_VOLUME_WITH_MUSIC }
    : { musicSoundVolume: 100, videoOriginalSoundVolume: 0 };
}

/**
 * id звука для musicSoundInfo: предпочитаем clip.id (страница звука открывается у зрителя),
 * иначе tracks[].id. commercialMusicId не берём - TikTok его отклоняет.
 */
export function tiktokSoundIdFromTrack(raw: unknown): string | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const clip = r["clip"] && typeof r["clip"] === "object" ? (r["clip"] as Record<string, unknown>) : null;
  const clipId = clip && typeof clip["id"] === "string" ? clip["id"].trim() : "";
  if (clipId) return clipId;
  const id = typeof r["id"] === "string" ? r["id"].trim() : "";
  return id || null;
}

export function normalizeTiktokCommercialTracks(raw: unknown): { id: string; name: string; artist: string }[] {
  const list = raw && typeof raw === "object" ? (raw as { tracks?: unknown }).tracks : null;
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const tracks: { id: string; name: string; artist: string }[] = [];
  for (const item of list) {
    const id = tiktokSoundIdFromTrack(item);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const row = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
    tracks.push({
      id,
      name: typeof row["name"] === "string" && row["name"].trim() ? row["name"].trim().slice(0, 200) : "Без названия",
      artist: typeof row["artist"] === "string" ? row["artist"].trim().slice(0, 200) : "",
    });
  }
  return tracks.slice(0, 100);
}

/** Следующий трек из списка трендов, по кругу. */
export function pickCycledTrack<T>(tracks: T[], index: number): T | null {
  if (!tracks.length) return null;
  const i = ((index % tracks.length) + tracks.length) % tracks.length;
  return tracks[i] ?? null;
}

export type AutopilotMusicApi = {
  value: AutopilotMusicSetting;
  /** false - миграции ещё нет: блок не показываем. */
  editable: boolean;
  save: (next: AutopilotMusicSetting) => Promise<{ ok: boolean }>;
};

/* ---------- Разнообразие музыки: ротация без повторов (1.98) ---------- */

/** Сколько последних треков человека помним (profiles.music_recent, миграция 0050). */
export const MUSIC_HISTORY_KEPT = 30;
/** Трек не повторяем, пока не прошло столько роликов (если каталог позволяет). */
export const MUSIC_NO_REPEAT_WINDOW = 12;

export type MusicPlatform = "instagram" | "tiktok";
export type MusicHistoryEntry = { id: string; platform: MusicPlatform; at: string };

export function parseMusicHistory(raw: unknown): MusicHistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: MusicHistoryEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const id = typeof r["id"] === "string" ? r["id"].trim().slice(0, 80) : "";
    const platform = r["platform"] === "tiktok" ? "tiktok" : r["platform"] === "instagram" ? "instagram" : null;
    if (!id || !platform) continue;
    out.push({ id, platform, at: typeof r["at"] === "string" ? r["at"] : "" });
    if (out.length >= MUSIC_HISTORY_KEPT) break;
  }
  return out;
}

/** Последние id треков сети, новые первыми. */
export function recentMusicIds(history: readonly MusicHistoryEntry[], platform: MusicPlatform): string[] {
  return history.filter((h) => h.platform === platform).map((h) => h.id);
}

/** Новые записи в начало, не больше MUSIC_HISTORY_KEPT. */
export function pushMusicHistory(
  history: readonly MusicHistoryEntry[],
  entries: readonly MusicHistoryEntry[],
): MusicHistoryEntry[] {
  return [...[...entries].reverse(), ...history].slice(0, MUSIC_HISTORY_KEPT);
}

/** Устойчивое число из строки (id ролика): у каждого ролика свой сдвиг по каталогу. */
export function musicSeed(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Трек для очередного ролика: не из последних MUSIC_NO_REPEAT_WINDOW у этого человека
 * (окно ужимается, если каталог маленький) и никогда не тот же, что в прошлом ролике,
 * если в каталоге больше одного трека. recent - новые первыми.
 */
export function pickFreshTrack<T>(
  tracks: readonly T[],
  idOf: (t: T) => string,
  recent: readonly string[],
  seed: number,
): T | null {
  const unique: T[] = [];
  const seen = new Set<string>();
  for (const t of tracks) {
    const id = idOf(t);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    unique.push(t);
  }
  if (!unique.length) return null;
  const window = Math.min(MUSIC_NO_REPEAT_WINDOW, Math.max(0, unique.length - 1));
  const blocked = new Set(recent.slice(0, window));
  let pool = unique.filter((t) => !blocked.has(idOf(t)));
  if (!pool.length) pool = unique.filter((t) => idOf(t) !== recent[0]);
  if (!pool.length) pool = unique;
  return pool[seed % pool.length] ?? null;
}

/**
 * Поисковые слова настроения для каталога Instagram по направлению и типу ролика:
 * к трендам добавляем треки под настроение, чтобы каталог был шире и ближе к ролику.
 */
export function musicMoodQueries(niche: string | null | undefined, scenario = false): string[] {
  if (scenario) return ["cinematic", "suspense", "dramatic"];
  switch (niche) {
    case "realty":
      return ["chill", "lofi", "upbeat", "deep house"];
    case "mlm":
      return ["motivation", "upbeat", "energy", "happy"];
    default:
      return ["lofi", "acoustic", "chill", "pop"];
  }
}

/** Слово настроения на этот запуск: по кругу от числа (дня или ролика). */
export function pickMoodQuery(queries: readonly string[], seed: number): string {
  if (!queries.length) return "";
  return queries[seed % queries.length] ?? "";
}
