/**
 * Проверка запаса подложек и контента для включённого автопилота.
 * Когда подложек или роликов на ближайшие дни не хватает, автопилот
 * переходит в жёлтый статус и просит пользователя пополнить запас.
 */

/** Ниже этого числа подложек автопилот предупреждает, что запас заканчивается. */
export const AUTOPILOT_MIN_BACKINGS = 3;

/** Ниже этого числа готовых/запланированных роликов на завтра считаем, что контента мало. */
export const AUTOPILOT_MIN_UPCOMING_CONTENT = 2;

export type AutopilotSupplyInput = {
  enabled: boolean;
  locked?: boolean | undefined;
  waitingForPlan?: boolean | undefined;
  /** Число подложек в библиотеке автопилота (undefined, если не передано). */
  backingsCount?: number | null | undefined;
  /** Флаг нехватки подложек (library.length === 0). */
  shortage?: boolean | undefined;
  /** Подложки есть только из воронки первого запуска - автопилот их не берёт. */
  funnelOnly?: boolean | undefined;
  /** Сколько роликов готово/запланировано на завтра. */
  tomorrowReady?: number | undefined;
  /** Сколько слотов нужно закрыть завтра (slotsPerDay). */
  tomorrowNeeded?: number | undefined;
};

export type AutopilotSupplyReason =
  | "no_backings_and_content"
  | "no_backings"
  | "low_backings"
  | "no_content"
  | "low_content";

export type AutopilotSupplyStatus = {
  warning: boolean;
  reason: AutopilotSupplyReason | null;
  backingsCount: number | null;
  missingBackings: boolean;
  lowBackings: boolean;
  missingContent: boolean;
  lowContent: boolean;
};

const OK_STATUS: AutopilotSupplyStatus = {
  warning: false,
  reason: null,
  backingsCount: null,
  missingBackings: false,
  lowBackings: false,
  missingContent: false,
  lowContent: false,
};

export function evaluateAutopilotSupply(input: AutopilotSupplyInput): AutopilotSupplyStatus {
  if (!input.enabled || input.locked || input.waitingForPlan) return OK_STATUS;

  const hasCount = typeof input.backingsCount === "number" && Number.isFinite(input.backingsCount);
  const backingsCount = hasCount ? Math.max(0, Math.floor(input.backingsCount!)) : null;

  const missingBackings = Boolean(input.shortage) || (backingsCount !== null && backingsCount === 0);
  const lowBackings = !missingBackings && backingsCount !== null && backingsCount < AUTOPILOT_MIN_BACKINGS;

  const tomorrowNeeded =
    typeof input.tomorrowNeeded === "number" && Number.isFinite(input.tomorrowNeeded)
      ? Math.max(0, Math.floor(input.tomorrowNeeded))
      : 0;
  const tomorrowReady =
    typeof input.tomorrowReady === "number" && Number.isFinite(input.tomorrowReady)
      ? Math.max(0, Math.floor(input.tomorrowReady))
      : 0;

  let missingContent = false;
  let lowContent = false;
  if (tomorrowNeeded > 0) {
    const target = Math.min(tomorrowNeeded, AUTOPILOT_MIN_UPCOMING_CONTENT);
    if (tomorrowReady === 0) missingContent = true;
    else if (tomorrowReady < target) lowContent = true;
  }

  let reason: AutopilotSupplyReason | null = null;
  if (missingBackings && (missingContent || lowContent)) {
    reason = "no_backings_and_content";
  } else if (missingBackings) {
    reason = "no_backings";
  } else if (lowBackings) {
    reason = "low_backings";
  } else if (missingContent) {
    reason = "no_content";
  } else if (lowContent) {
    reason = "low_content";
  }

  return {
    warning: reason !== null,
    reason,
    backingsCount,
    missingBackings,
    lowBackings,
    missingContent,
    lowContent,
  };
}
