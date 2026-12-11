/**
 * Баланс кредитов (1.402): общие для клиента и сервера настройки и расчёты.
 * Кредиты - отдельная сущность на уровне пользователя (таблица user_credits, миграция 0086),
 * подписка задаёт только размер месячного пакета. Все цены действий - здесь, в одном месте.
 */

/** Месячный пакет кредитов по подписке. 2500 - пакет платной подписки (как в плане от 06.12). */
export const PLAN_MONTHLY_CREDITS = {
  free: 100,
  paid: 2500,
} as const;

export type CreditPlan = keyof typeof PLAN_MONTHLY_CREDITS;

/** Сколько кредитов стоит одно действие. */
export const CREDIT_COSTS = {
  carousel: 10,
  video: 50,
  analysis: 20,
  okiAnswer: 1,
} as const;

export type CreditAction = keyof typeof CREDIT_COSTS;

export const CREDIT_ACTIONS: readonly CreditAction[] = ["carousel", "video", "analysis", "okiAnswer"];

export type CreditsSummary = {
  balance: number;
  allowance: number;
  periodEnd: string;
};

export function allowanceForPlan(plan: CreditPlan): number {
  return PLAN_MONTHLY_CREDITS[plan];
}

/** Процент израсходованного за месяц (0-100, целое). */
export function usedPercent(balance: number, allowance: number): number {
  if (allowance <= 0) return balance > 0 ? 0 : 100;
  const used = Math.max(0, allowance - Math.max(0, balance));
  return Math.min(100, Math.round((used / allowance) * 100));
}

/** Доля остатка для полоски (0-1). */
export function remainingRatio(balance: number, allowance: number): number {
  if (allowance <= 0) return 0;
  return Math.min(1, Math.max(0, balance / allowance));
}

/** На сколько действий каждого вида хватит остатка (остаток делим на цену). */
export function creditCoverage(balance: number): Record<CreditAction, number> {
  const b = Math.max(0, Math.floor(balance));
  return {
    carousel: Math.floor(b / CREDIT_COSTS.carousel),
    video: Math.floor(b / CREDIT_COSTS.video),
    analysis: Math.floor(b / CREDIT_COSTS.analysis),
    okiAnswer: Math.floor(b / CREDIT_COSTS.okiAnswer),
  };
}

/** Тот же день следующего месяца (31 января -> 28/29 февраля). */
export function addMonth(d: Date): Date {
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + 1;
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(
    Date.UTC(y, m, Math.min(d.getUTCDate(), lastDay), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds()),
  );
}

/** Текущий период: двигаем окно помесячно, пока его конец не окажется позже now. */
export function rollPeriod(periodStart: Date, periodEnd: Date, now: Date): { start: Date; end: Date; rolled: boolean } {
  let start = periodStart;
  let end = periodEnd;
  let rolled = false;
  let guard = 0;
  while (end.getTime() <= now.getTime() && guard < 1200) {
    start = end;
    end = addMonth(end);
    rolled = true;
    guard += 1;
  }
  return { start, end, rolled };
}

/** Число в русском виде с пробелами-разделителями тысяч: 2 500. */
export function formatCredits(n: number): string {
  return Math.max(0, Math.floor(n)).toLocaleString("ru-RU").replace(/\u00a0|\u202f/g, " ");
}
