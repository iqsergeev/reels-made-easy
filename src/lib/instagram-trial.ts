/**
 * Режим публикации Reels в Instagram: основная лента или пробный ролик (Instagram Trial Reels).
 * Пробный ролик сначала видят только те, кто не подписан; в профиле и ленте подписчиков его нет.
 * Zernio: platformSpecificData.trialParams.graduationStrategy (MANUAL | SS_PERFORMANCE),
 * Graph API: trial_params.graduation_strategy у контейнера REELS. Чистые помощники без сети.
 */

/** Режимы, которые можно сохранить на аккаунте (общее значение по умолчанию). */
export const INSTAGRAM_REELS_MODES = ["feed", "trial"] as const;
/**
 * Режим выхода ролика: «Основная лента», «Пробный» и «Reels» (только вкладка Reels, shareToFeed: false).
 * «Reels» выбирают только у конкретного ролика (1.183), на аккаунте он не хранится.
 */
export type InstagramReelsMode = (typeof INSTAGRAM_REELS_MODES)[number] | "reels";

/** MANUAL - переносишь в основную ленту сам в приложении; SS_PERFORMANCE - Instagram переносит сам, если ролик зашёл. */
export const TRIAL_GRADUATIONS = ["SS_PERFORMANCE", "MANUAL"] as const;
export type TrialGraduation = (typeof TRIAL_GRADUATIONS)[number];

export type InstagramReelsSetting = { mode: InstagramReelsMode; graduation: TrialGraduation };

/** По умолчанию - пробный ролик с автопереносом в основную ленту, если зайдёт. */
export const DEFAULT_REELS_SETTING: InstagramReelsSetting = {
  mode: "trial",
  graduation: "SS_PERFORMANCE",
};

export function parseReelsMode(raw: unknown): InstagramReelsMode {
  return raw === "feed" ? "feed" : "trial";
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
