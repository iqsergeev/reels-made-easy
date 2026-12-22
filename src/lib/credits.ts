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
  /** Общий доступный остаток (месячный + несгораемый докупленный). */
  balance: number;
  allowance: number;
  periodEnd: string;
  /** Остаток месячного пакета по подписке. */
  monthlyBalance?: number;
  /** Несгораемый остаток докупленных пакетов. */
  topupBalance?: number;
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

/** «кредит», «кредита», «кредитов». */
export function creditWord(n: number): string {
  const m = Math.abs(Math.floor(n)) % 100;
  const d = m % 10;
  if (m > 10 && m < 20) return "кредитов";
  if (d === 1) return "кредит";
  if (d >= 2 && d <= 4) return "кредита";
  return "кредитов";
}

/** Подписка и пакет, которые видит человек в чате (тот же вид, что HelpBilling в cabinet-help.ts). */
export type OkiBillingView = {
  credits: number;
  balance: number | null;
  admin?: true;
  plan?: "paid" | "free" | "admin";
  allowance?: number;
  periodEnd?: string | null;
};

/** Название подписки: есть подписка - «Подписка xReels», нет - «Подписка не оплачена», у админа - «Админ». */
export function planLabel(plan: OkiBillingView["plan"], lang: "ru" | "en" = "ru"): string | null {
  if (plan === "admin") return lang === "en" ? "Admin" : "Админ";
  if (plan === "paid") return lang === "en" ? "xReels subscription" : "Подписка xReels";
  if (plan === "free") return lang === "en" ? "No subscription" : "Подписка не оплачена";
  return null;
}

/** «Осталось 2 499 из 2 500» (пакет известен) или «Осталось 2 499». */
export function creditsLeftLabel(b: Pick<OkiBillingView, "balance" | "allowance">, lang: "ru" | "en" = "ru"): string | null {
  if (b.balance === null || b.balance === undefined) return null;
  const left = formatCredits(b.balance);
  const of = typeof b.allowance === "number" && b.allowance > 0 ? (lang === "en" ? ` of ${formatCredits(b.allowance)}` : ` из ${formatCredits(b.allowance)}`) : "";
  return (lang === "en" ? "Left " : "Осталось ") + left + of;
}

/** Дата нового пакета по Москве: 15.01. */
export function nextPackDate(periodEnd: string | null | undefined): string | null {
  if (!periodEnd) return null;
  const t = Date.parse(periodEnd);
  if (Number.isNaN(t)) return null;
  return new Date(t).toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit", timeZone: "Europe/Moscow" });
}

/**
 * Строка под ответом OKI: «Списано 1 кредит · Демо-доступ · Осталось 39 из 100 кредитов», «Бесплатный ответ · Демо-доступ · Осталось 5 из 100 кредитов».
 * Только короткое тире, слово «подписка», без названий сервисов.
 */
export function okiBillingLine(b: OkiBillingView, lang: "ru" | "en" = "ru"): string {
  const admin = b.admin || b.plan === "admin";
  if (admin) {
    const price = lang === "en" ? "Reply: free" : "Ответ: бесплатно";
    return [price, planLabel("admin", lang), creditsLeftLabel(b, lang)].filter(Boolean).join(" · ");
  }
  // Стоимость именно этого ответа, не баланс: «Бесплатный ответ» / «Списано 1 кредит».
  const price =
    b.credits <= 0
      ? lang === "en" ? "Free reply" : "Бесплатный ответ"
      : lang === "en"
        ? "Spent " + b.credits + " " + (b.credits === 1 ? "credit" : "credits")
        : "Списано " + b.credits + " " + creditWord(b.credits);
  const plan = b.plan === "free" ? (lang === "en" ? "Demo access" : "Демо-доступ") : planLabel(b.plan, lang);
  let left: string | null = null;
  if (b.balance !== null && b.balance !== undefined) {
    const bal = formatCredits(b.balance);
    const hasOf = typeof b.allowance === "number" && b.allowance > 0;
    if (lang === "en") left = hasOf ? bal + " of " + formatCredits(b.allowance as number) + " credits left" : bal + " credits left";
    else left = "Осталось " + bal + (hasOf ? " из " + formatCredits(b.allowance as number) : "") + " кредитов";
  }
  return [price, plan, left].filter(Boolean).join(" · ");
}

/** Подробности в карточке «Кредиты закончились»: подписка и остаток, когда придёт новый пакет. */
export function okiNoCreditsDetails(b: OkiBillingView | undefined, lang: "ru" | "en" = "ru"): string[] {
  if (!b) return [];
  const first = [planLabel(b.plan, lang), creditsLeftLabel(b, lang)].filter(Boolean).join(" · ");
  const date = nextPackDate(b.periodEnd);
  const second = date ? (lang === "en" ? `New pack: ${date}` : `Новый пакет придёт ${date}`) : "";
  return [first, second].filter(Boolean);
}

/** Число в русском виде с пробелами-разделителями тысяч: 2 500. */
export function formatCredits(n: number): string {
  return Math.max(0, Math.floor(n)).toLocaleString("ru-RU").replace(/\u00a0|\u202f/g, " ");
}
