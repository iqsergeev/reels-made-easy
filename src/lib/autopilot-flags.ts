export type AutopilotFlags = {
  /** Автоматически принимать подложки для автопилота без подтверждения. */
  acceptBackings: boolean;
  /** Автоматически выкладывать ролики из календаря в подключённые соцсети. */
  autoPublish: boolean;
  /** Автоматически генерировать обложку перед выкладкой в автопилоте, если у ролика её ещё нет. По умолчанию выключен. */
  generateCover: boolean;
};

export const DEFAULT_AUTOPILOT_FLAGS: AutopilotFlags = {
  acceptBackings: false,
  autoPublish: false,
  generateCover: false,
};
