/**
 * Режим публикации Reels в Instagram: основная лента или пробный ролик (Instagram Trial Reels).
 * Пробный ролик сначала видят только те, кто не подписан; в профиле и ленте подписчиков его нет.
 * Zernio: platformSpecificData.trialParams.graduationStrategy (MANUAL | SS_PERFORMANCE),
 * Graph API: trial_params.graduation_strategy у контейнера REELS. Чистые помощники без сети.
 */

export const INSTAGRAM_REELS_MODES = ["feed", "trial"] as const;
export type InstagramReelsMode = (typeof INSTAGRAM_REELS_MODES)[number];

/** MANUAL - переносишь в основную ленту сам в приложении; SS_PERFORMANCE - Instagram переносит сам, если ролик зашёл. */
export const TRIAL_GRADUATIONS = ["SS_PERFORMANCE", "MANUAL"] as const;
export type TrialGraduation = (typeof TRIAL_GRADUATIONS)[number];

export type InstagramReelsSetting = { mode: InstagramReelsMode; graduation: TrialGraduation };

/** По умолчанию - основная лента; если выбран пробный - автоперенос, если зайдёт. */
export const DEFAULT_REELS_SETTING: InstagramReelsSetting = {
  mode: "feed",
  graduation: "SS_PERFORMANCE",
};

export function parseReelsMode(raw: unknown): InstagramReelsMode {
  return raw === "trial" ? "trial" : "feed";
}

export function parseTrialGraduation(raw: unknown): TrialGraduation {
  return raw === "MANUAL" ? "MANUAL" : "SS_PERFORMANCE";
}

export function parseReelsSetting(
  row: { instagram_reels_mode?: unknown; instagram_trial_graduation?: unknown } | null | undefined,
): InstagramReelsSetting {
  return {
    mode: parseReelsMode(row?.instagram_reels_mode),
    graduation: parseTrialGraduation(row?.instagram_trial_graduation),
  };
}

export type InstagramTrialParams = { graduationStrategy: TrialGraduation };

/** trialParams для записи instagram в Zernio; для основной ленты - undefined (поле не шлём). */
export function trialParams(
  setting: InstagramReelsSetting | null | undefined,
): InstagramTrialParams | undefined {
  if (!setting || setting.mode !== "trial") return undefined;
  return { graduationStrategy: setting.graduation };
}

/** Ссылка на настройку в «Профиле» и в окне «Опубликовать»: клиентский API без сервера в тестах. */
export type InstagramReelsModeApi = {
  value: InstagramReelsSetting;
  /** false - миграции ещё нет: выбор не сохранить, блок не показываем. */
  editable: boolean;
  save: (next: InstagramReelsSetting) => Promise<{ ok: boolean }>;
};
