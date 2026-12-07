/** Два пользовательских флага автопилота (0068). Мастер вкл/выкл по-прежнему gallery_autopilot. */
export type AutopilotFlags = {
  acceptBackings: boolean;
  autoPublish: boolean;
};

export const DEFAULT_AUTOPILOT_FLAGS: AutopilotFlags = {
  acceptBackings: false,
  autoPublish: false,
};
