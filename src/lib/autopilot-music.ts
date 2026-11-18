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
