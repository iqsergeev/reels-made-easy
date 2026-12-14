/** Чего не хватает, чтобы автопилот публиковал сам (1.470). null - всё готово. */
export type AutopilotPublishMissing = "subscription" | "key" | "account" | "addon" | null;

export type AutopilotPublishState = {
  /** Тумблер «Публиковать сам» (profiles.autopilot_auto_publish). По умолчанию выключен. */
  publish: boolean;
  missing: AutopilotPublishMissing;
};

export const DEFAULT_AUTOPILOT_PUBLISH: AutopilotPublishState = { publish: false, missing: null };

/** Порядок проверки: подписка (или админ) -> свой ключ автопостинга -> подключённый аккаунт -> оплата аккаунта. */
export function autopilotPublishMissing(p: {
  paid: boolean;
  hasKey: boolean;
  accounts: number;
  coveredAccounts: number;
}): AutopilotPublishMissing {
  if (!p.paid) return "subscription";
  if (!p.hasKey) return "key";
  if (p.accounts <= 0) return "account";
  if (p.coveredAccounts <= 0) return "addon";
  return null;
}
