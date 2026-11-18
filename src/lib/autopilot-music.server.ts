/** Чтение настройки музыки автопилота (0037) и сборка треков для отложенной публикации. */
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  DEFAULT_AUTOPILOT_MUSIC,
  instagramAudioFromChoice,
  normalizeTiktokCommercialTracks,
  parseAutopilotMusicSetting,
  pickCycledTrack,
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

/**
 * Трек Instagram и, для режима «трендовая автоматически», коммерческий звук TikTok.
 * Если каталог недоступен (нет Facebook-входа, нет Business-аккаунта, трек пропал) - без музыки,
 * публикацию не срываем.
 */
export async function resolveAutopilotPublishMusic(p: {
  key: string;
  setting: AutopilotMusicSetting;
  instagramAccountId: string | null;
  tiktokAccountId: string | null;
  index?: number;
}): Promise<{ instagramAudio?: InstagramAudioConfiguration; tiktokAudio?: TiktokAudioConfiguration }> {
  const index = p.index ?? 0;
  let instagramAudio: InstagramAudioConfiguration | undefined;
  let tiktokAudio: TiktokAudioConfiguration | undefined;
  if (p.setting.mode === "none") return {};

  const { searchInstagramAudio, getInstagramAudio, listTiktokCommercialMusic } = await import("./zernio.server");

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
      const res = await searchInstagramAudio(p.key, p.instagramAccountId);
      if (res.ok) {
        const track = pickCycledTrack(res.tracks, index);
        if (track) {
          instagramAudio = instagramAudioFromChoice({
            audioId: track.audioId,
            keepVideoSound: p.setting.keepVideoSound,
          });
        }
      }
    }
  }

  if (p.setting.mode === "trending" && p.tiktokAccountId) {
    const res = await listTiktokCommercialMusic(p.key, p.tiktokAccountId);
    if (res.ok) {
      const track = pickCycledTrack(res.tracks, index);
      if (track) {
        tiktokAudio = { musicSoundId: track.id, ...tiktokSoundVolumes(p.setting.keepVideoSound) };
      }
    }
  }

  return { ...(instagramAudio ? { instagramAudio } : {}), ...(tiktokAudio ? { tiktokAudio } : {}) };
}

/** Реэкспорт нормализации, чтобы тесты сервера не тянули лишнее из zernio. */
export { normalizeTiktokCommercialTracks };
