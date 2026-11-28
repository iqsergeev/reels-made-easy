/** Чтение настройки музыки автопилота (0037) и сборка треков для отложенной публикации. */
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  DEFAULT_AUTOPILOT_MUSIC,
  instagramAudioFromChoice,
  normalizeTiktokCommercialTracks,
  parseAutopilotMusicSetting,
  pickCycledTrack,
  pickFreshTrack,
  tiktokSoundVolumes,
  type AutopilotMusicSetting,
} from "./autopilot-music";
import { isMissingColumn } from "./reel-batches.functions";
import type { InstagramAudioConfiguration } from "./zernio.server";

export type TiktokAudioConfiguration = {
  musicSoundId: string;
  musicSoundVolume: number;
  videoOriginalSoundVolume: number;
};

export async function loadAutopilotMusic(
  db: SupabaseClient,
  userId: string,
): Promise<{ setting: AutopilotMusicSetting; editable: boolean }> {
  const { data, error } = await db
    .from("profiles")
    .select(
      "autopilot_music_mode, autopilot_music_keep_video_sound, autopilot_music_audio_id, autopilot_music_title, autopilot_music_artist",
    )
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    if (!isMissingColumn(error)) console.error("autopilot music load failed", error.message);
    return { setting: DEFAULT_AUTOPILOT_MUSIC, editable: !isMissingColumn(error) };
  }
  return { setting: parseAutopilotMusicSetting(data), editable: true };
}

/** Каталоги треков на один запуск автопубликации: не спрашиваем Zernio на каждый ролик. */
export type MusicCatalogCache = {
  instagram?: Promise<{ audioId: string }[] | null>;
  tiktok?: Promise<{ id: string }[] | null>;
};

/**
 * Трек Instagram и, для режима «трендовая автоматически», коммерческий звук TikTok.
 * Если каталог недоступен (нет Facebook-входа, нет Business-аккаунта, трек пропал) - без музыки,
 * публикацию не срываем.
 *
 * С recent и seed трек выбирается без повтора последних роликов человека (pickFreshTrack),
 * к трендам Instagram добавляются треки по слову настроения mood. Без них - старый круг по index.
 */
export async function resolveAutopilotPublishMusic(p: {
  key: string;
  setting: AutopilotMusicSetting;
  instagramAccountId: string | null;
  tiktokAccountId: string | null;
  index?: number;
  recent?: { instagram: readonly string[]; tiktok: readonly string[] };
  seed?: number;
  mood?: string;
  catalog?: MusicCatalogCache;
}): Promise<{
  instagramAudio?: InstagramAudioConfiguration;
  tiktokAudio?: TiktokAudioConfiguration;
  picked?: { instagram?: string; tiktok?: string };
}> {
  const index = p.index ?? 0;
  const rotate = Boolean(p.recent) && p.seed !== undefined;
  const seed = p.seed ?? index;
  let instagramAudio: InstagramAudioConfiguration | undefined;
  let tiktokAudio: TiktokAudioConfiguration | undefined;
  const picked: { instagram?: string; tiktok?: string } = {};
  if (p.setting.mode === "none") return {};

  const { searchInstagramAudio, getInstagramAudio, listTiktokCommercialMusic } = await import("./zernio.server");
  const catalog = p.catalog ?? {};

  if (p.instagramAccountId) {
    if (p.setting.mode === "custom") {
      const audioId = p.setting.track?.audioId;
      if (audioId) {
        const check = await getInstagramAudio(p.key, p.instagramAccountId, audioId);
        if (check.ok) {
          instagramAudio = instagramAudioFromChoice({
            audioId,
            keepVideoSound: p.setting.keepVideoSound,
          });
        }
      }
    } else if (p.setting.mode === "trending") {
      const accountId = p.instagramAccountId;
      catalog.instagram ??= (async () => {
        const res = await searchInstagramAudio(p.key, accountId);
        if (!res.ok) return null;
        const tracks: { audioId: string }[] = [...res.tracks];
        if (rotate && p.mood) {
          // Треки под настроение расширяют каталог; сбой поиска не мешает трендам.
          const mood = await searchInstagramAudio(p.key, accountId, p.mood).catch(() => null);
          if (mood?.ok) tracks.push(...mood.tracks);
        }
        return tracks;
      })();
      const tracks = await catalog.instagram;
      if (tracks) {
        const track = rotate
          ? pickFreshTrack(tracks, (t) => t.audioId, p.recent?.instagram ?? [], seed)
          : pickCycledTrack(tracks, index);
        if (track) {
          picked.instagram = track.audioId;
          instagramAudio = instagramAudioFromChoice({
            audioId: track.audioId,
            keepVideoSound: p.setting.keepVideoSound,
          });
        }
      }
    }
  }

  if (p.setting.mode === "trending" && p.tiktokAccountId) {
    const accountId = p.tiktokAccountId;
    catalog.tiktok ??= listTiktokCommercialMusic(p.key, accountId).then((res) => (res.ok ? res.tracks : null));
    const tracks = await catalog.tiktok;
    if (tracks) {
      const track = rotate
        ? pickFreshTrack(tracks, (t) => t.id, p.recent?.tiktok ?? [], seed)
        : pickCycledTrack(tracks, index);
      if (track) {
        picked.tiktok = track.id;
        tiktokAudio = { musicSoundId: track.id, ...tiktokSoundVolumes(p.setting.keepVideoSound) };
      }
    }
  }

  return {
    ...(instagramAudio ? { instagramAudio } : {}),
    ...(tiktokAudio ? { tiktokAudio } : {}),
    ...(picked.instagram || picked.tiktok ? { picked } : {}),
  };
}

/** Реэкспорт нормализации, чтобы тесты сервера не тянули лишнее из zernio. */
export { normalizeTiktokCommercialTracks };
