/**
 * Настройки публикации одного ролика («Цех», 1.183): режим выхода и музыка.
 * Раньше это были два общих переключателя в разделе «Режимы»; теперь у каждого ролика свой выбор,
 * а общие значения аккаунта (profiles.instagram_reels_mode, autopilot_music_*) остаются
 * скрытыми значениями по умолчанию: для автопилота, старых роликов и роликов без своего выбора.
 *
 * Три режима и что уходит в публикацию Instagram (platformSpecificData):
 * - reels - «Reels»: ролик только во вкладке Reels, на основной сетке профиля его нет: shareToFeed: false;
 * - feed - «Основная лента»: обычный Reels, виден и в Reels, и в ленте профиля (shareToFeed по умолчанию true): поля не шлём;
 * - trial - «Пробный»: Trial Reels, сначала виден только тем, кто не подписан: trialParams.graduationStrategy.
 * Чистые помощники без сети и React.
 */
import {
  parseTrialGraduation,
  type InstagramReelsMode,
  type InstagramReelsSetting,
  type InstagramTrialParams,
  type TrialGraduation,
} from "./instagram-trial";
import type { AutopilotMusicSetting } from "./autopilot-music";

export const VIDEO_MODES = ["reels", "feed", "trial"] as const;
export type VideoMode = InstagramReelsMode;

/** Музыка ролика: трендовая из каталога или без музыки. Нет значения - как в настройках аккаунта. */
export const VIDEO_MUSIC_CHOICES = ["trending", "none"] as const;
export type VideoMusicChoice = (typeof VIDEO_MUSIC_CHOICES)[number];

export type VideoOptions = {
  mode?: VideoMode;
  /** Только для trial: перенос в основную ленту. */
  graduation?: TrialGraduation;
  music?: VideoMusicChoice;
  /** Для трендовой музыки: оставить звук ролика (музыка 50 / видео 100). Нет значения - как в аккаунте. */
  keepVideoSound?: boolean;
};

export function isVideoMode(v: unknown): v is VideoMode {
  return typeof v === "string" && (VIDEO_MODES as readonly string[]).includes(v);
}

/** Разбор значения из базы (jsonb) или от клиента: лишнее и неверное отбрасываем. null - своего выбора нет. */
export function parseVideoOptions(raw: unknown): VideoOptions | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const out: VideoOptions = {};
  if (isVideoMode(r["mode"])) {
    out.mode = r["mode"];
    if (r["mode"] === "trial") out.graduation = parseTrialGraduation(r["graduation"]);
  }
  if (r["music"] === "trending" || r["music"] === "none") {
    out.music = r["music"];
    if (r["music"] === "trending" && typeof r["keepVideoSound"] === "boolean")
      out.keepVideoSound = r["keepVideoSound"];
  }
  return out.mode || out.music ? out : null;
}

/** То, что пишем в базу: без пустых полей, graduation только у пробного. */
export function serializeVideoOptions(o: VideoOptions | null | undefined): VideoOptions | null {
  return parseVideoOptions(o ?? null);
}

/** Режим аккаунта (feed | trial) как режим ролика. */
export function accountDefaultMode(setting: InstagramReelsSetting): {
  mode: VideoMode;
  graduation: TrialGraduation;
} {
  return { mode: setting.mode === "trial" ? "trial" : "feed", graduation: setting.graduation };
}

/** Итоговый выбор ролика: свой, иначе значение аккаунта. */
export function effectiveMode(
  own: VideoOptions | null | undefined,
  account: InstagramReelsSetting,
): { mode: VideoMode; graduation: TrialGraduation } {
  const base = accountDefaultMode(account);
  if (!own?.mode) return base;
  return {
    mode: own.mode,
    graduation: own.mode === "trial" ? (own.graduation ?? base.graduation) : base.graduation,
  };
}

/** Что менять в запросе Instagram для режима. */
export type InstagramModePlan = {
  /** trialParams только у «Пробного». */
  trial: InstagramTrialParams | undefined;
  /** false - «Reels»: ролик только во вкладке Reels. undefined - поле не шлём (основная лента). */
  shareToFeed: false | undefined;
};

export function instagramPlan(mode: VideoMode, graduation: TrialGraduation): InstagramModePlan {
  if (mode === "trial")
    return { trial: { graduationStrategy: graduation }, shareToFeed: undefined };
  if (mode === "reels") return { trial: undefined, shareToFeed: false };
  return { trial: undefined, shareToFeed: undefined };
}

/** Режим из окна «Опубликовать» (три варианта + перенос). */
export type VideoModeChoice = InstagramReelsSetting;

export function planForChoice(choice: VideoModeChoice): InstagramModePlan {
  return instagramPlan(choice.mode, choice.graduation);
}

/** Настройка музыки аккаунта с учётом выбора ролика: «Без музыки» и «Трендовая» перекрывают общую. */
export function musicSettingFor(
  own: VideoOptions | null | undefined,
  account: AutopilotMusicSetting,
): AutopilotMusicSetting {
  if (own?.music === "none") return { ...account, mode: "none" };
  if (own?.music === "trending")
    return {
      ...account,
      mode: "trending",
      keepVideoSound: own.keepVideoSound ?? account.keepVideoSound,
    };
  return account;
}

/** Часть ключа идемпотентности: «Reels» - другой пост, чем «Основная лента». */
export function planKeyPart(plan: InstagramModePlan): string | null {
  return plan.shareToFeed === false ? "r" : null;
}

/** Что видит человек у ролика: свой выбор или значение аккаунта (скрытое по умолчанию). */
export type ResolvedVideoOptions = {
  mode: VideoMode;
  graduation: TrialGraduation;
  /** custom - у аккаунта выбран свой трек (старая настройка): показываем его как «из настроек». */
  music: VideoMusicChoice | "custom";
  keepVideoSound: boolean;
};

export function resolveVideoOptions(
  own: VideoOptions | null | undefined,
  accountReels: InstagramReelsSetting,
  accountMusic: AutopilotMusicSetting,
): ResolvedVideoOptions {
  const m = effectiveMode(own, accountReels);
  const music: ResolvedVideoOptions["music"] =
    own?.music ?? (accountMusic.mode === "custom" ? "custom" : accountMusic.mode);
  return {
    mode: m.mode,
    graduation: m.graduation,
    music,
    keepVideoSound:
      own?.music === "trending" && own.keepVideoSound !== undefined
        ? own.keepVideoSound
        : accountMusic.keepVideoSound,
  };
}
