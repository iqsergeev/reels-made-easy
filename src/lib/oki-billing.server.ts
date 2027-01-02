/**
 * Списание кредитов за ответы OKI (чат и голос без MCP) и за генерацию хуков через MCP (1.482).
 *
 * 1. До вызова модели - okiCreditsGate: остаток меньше 1 кредита - модель не зовём (у админа не проверяем).
 * 2. После ответа - chargeAiUsage: реальные токены каждого вызова (из ответа модели, те же, что в логе [oki-ai]),
 *    себестоимость = токены × цена модели × курс USD/RUB, × наценка, в кредиты (1 кредит = 1 ₽) с округлением вверх,
 *    минимум 1 (ai-pricing.ts). Списание - debitCredits (атомарная функция БД), журнал - oki_usage_ledger (0097).
 * Платный ответ - тот, где была модель «основного» вызова (ответ чата, голос, ответ про подписку, хуки MCP).
 * Вспомогательные вызовы (приветствие, фоновая память) в цену не входят: пишутся в журнал с 0 кредитов.
 * Админ не платит: строки журнала с 0 и пометкой admin. Неоплаченные сюда не доходят - их раньше
 * останавливает заглушка подписки (oki-gate.server.ts). Чат OKI работает строго по кредитам, без дневного лимита вопросов.
 */
import type { AiUsageCall, UsageScope } from "./ai-usage.server";
import { AI_CREDIT_MARKUP, usageCost, usdRubRate } from "./ai-pricing";
import { CREDIT_COSTS } from "./credits";
import type { DebitResult } from "./credits.server";
import type { CreditPlan } from "./credits";
import type { HelpBilling } from "./cabinet-help";
import { consiliumExtraCredits } from "./consilium-pricing";

export type UsageLedgerKind = "oki_chat" | "oki_voice" | "oki_sales" | "oki_greeting" | "oki_memory" | "mcp_hooks" | "other";

/** Метки вызовов, за которые берём деньги в чате OKI. */
export const OKI_BILLABLE_CALL_KINDS: readonly string[] = ["chat-help", "chat-plan", "voice", "voice-stream"];

export function ledgerKindFor(callKind: string, fallback: UsageLedgerKind = "other"): UsageLedgerKind {
  if (callKind === "chat-help") return "oki_chat";
  if (callKind === "voice" || callKind === "voice-stream") return "oki_voice";
  if (callKind === "chat-plan") return "oki_sales";
  if (callKind === "chat-greeting") return "oki_greeting";
  if (callKind === "oki-memory") return "oki_memory";
  return fallback;
}

export type UsageLedgerRow = {
  user_id: string;
  turn_id: string | null;
  kind: UsageLedgerKind;
  call_kind: string;
  model: string;
  prompt_tokens: number;
  completion_tokens: number;
  cost_usd: number;
  cost_rub: number;
  usd_rub_rate: number;
  markup: number;
  credits_charged: number;
  balance_after: number | null;
  note: string | null;
};

/** Цена ответа, подписка и остаток - для строки под ответом в чате (тот же вид, что HelpBilling). */
export type ChargeInfo = HelpBilling;

/** Подписка и пакет кредитов человека (читает сервер, только свои данные). */
export type CreditAccount = { balance: number; allowance: number; periodEnd: string | null; plan: CreditPlan };

/** Подписка и пакет для показа: админ - «Админ», иначе подписка или её отсутствие. */
export function accountInfo(account: CreditAccount | null, admin: boolean): Omit<HelpBilling, "credits" | "balance"> {
  const plan = admin ? "admin" : (account?.plan ?? null);
  return {
    ...(admin ? { admin: true as const } : {}),
    ...(plan ? { plan } : {}),
    ...(account ? { allowance: account.allowance, periodEnd: account.periodEnd } : {}),
  };
}

export type BillingDeps = {
  isAdmin: (userId: string) => Promise<boolean>;
  /** Подписка, остаток и пакет (строка кредитов создаётся при первом чтении). null - не удалось прочитать. */
  account: (userId: string) => Promise<CreditAccount | null>;
  debit: (userId: string, amount: number, reason: string) => Promise<DebitResult>;
  insertLedger: (rows: UsageLedgerRow[]) => Promise<void>;
  rate?: () => number;
};

const realDeps: BillingDeps = {
  isAdmin: async (userId) => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { loadUserFeatures } = await import("./user-features");
      return (await loadUserFeatures(supabaseAdmin, userId)).admin;
    } catch {
      return false;
    }
  },
  account: async (userId) => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { ensureUserCredits, creditPlanFor } = await import("./credits.server");
      const [plan, sum] = await Promise.all([
        creditPlanFor(supabaseAdmin as never, userId),
        ensureUserCredits(supabaseAdmin as never, userId),
      ]);
      return { balance: sum.balance, allowance: sum.allowance, periodEnd: sum.periodEnd || null, plan };
    } catch (e) {
      console.error("[oki-credits] balance read failed", e instanceof Error ? e.message : "error");
      return null;
    }
  },
  debit: async (userId, amount, reason) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { debitCredits } = await import("./credits.server");
    return debitCredits(supabaseAdmin as never, userId, amount, reason);
  },
  insertLedger: async (rows) => {
    if (!rows.length) return;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("oki_usage_ledger" as never).insert(rows as never);
    // Таблицы ещё нет (миграция 0097 не применена) - списание всё равно прошло, журнал только в лог.
    if (error) console.error("[oki-credits] ledger insert failed", error.message);
  },
};

let deps: BillingDeps = realDeps;

/** Только для тестов. */
export function __setBillingTestDeps(d: Partial<BillingDeps> | null): void {
  deps = d ? { ...realDeps, ...d } : realDeps;
}

export type CreditsGate =
  | { ok: true; admin: boolean; balance: number | null; account: CreditAccount | null }
  | { ok: false; reason: "no_credits"; balance: number; account: CreditAccount; info: HelpBilling };

/**
 * Хватает ли кредитов на ответ модели. Админ - так же, как все. Остаток не прочитать (сбой базы) -
 * пропускаем: человек не должен остаться без ответа из-за сбоя, списание после ответа попробует снова.
 */
export async function okiCreditsGate(userId: string): Promise<CreditsGate> {
  const [admin, account] = await Promise.all([deps.isAdmin(userId), deps.account(userId)]);
  // Админ проверяется по балансу и платит кредитами как все (решение владельца 2026-12-23).
  if (!account) return { ok: true, admin, balance: null, account: null };
  if (account.balance < 1) {
    return { ok: false, reason: "no_credits", balance: account.balance, account, info: { credits: 0, balance: account.balance, ...accountInfo(account, false) } };
  }
  return { ok: true, admin, balance: account.balance, account };
}

/** Чистый расчёт: сколько стоит набор вызовов и строки журнала (до списания). */
export function priceUsage(p: {
  calls: readonly AiUsageCall[];
  billableKinds: readonly string[] | "all";
  rate?: number;
  markup?: number;
}): { billable: boolean; credits: number; costUsd: number; costRub: number; perCall: Array<AiUsageCall & { costUsd: number; costRub: number; priceKnown: boolean; billable: boolean }> } {
  const rate = p.rate ?? usdRubRate();
  const markup = p.markup ?? AI_CREDIT_MARKUP;
  const okCalls = p.calls.filter((c) => c.ok);
  const isBillable = (c: AiUsageCall) => c.ok && (p.billableKinds === "all" || p.billableKinds.includes(c.kind));
  const billable = okCalls.some(isBillable);
  const perCall = p.calls.map((c) => {
    const cost = usageCost({ model: c.model, promptTokens: c.promptTokens, completionTokens: c.completionTokens }, rate);
    return { ...c, costUsd: cost.costUsd, costRub: cost.costRub, priceKnown: cost.priceKnown, billable: isBillable(c) };
  });
  // В цену ответа входят все удачные вызовы этого запроса (повтор со схемой, ответ про подписку и т.п.).
  const costUsd = perCall.filter((c) => c.ok).reduce((s, c) => s + c.costUsd, 0);
  const costRub = costUsd * rate;
  // Решение владельца 2026-12-23: любой ответ OKI стоит ровно CREDIT_COSTS.okiAnswer, независимо от токенов.
  // Токены и себестоимость по-прежнему пишутся в журнал для учёта.
  void markup;
  return { billable, credits: billable ? CREDIT_COSTS.okiAnswer : 0, costUsd, costRub, perCall };
}

const round = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;

/**
 * После ответа: списать кредиты и записать журнал. Возвращает цену и остаток для чата
 * (null - модель не вызывалась или вызов не платный: ответ бесплатный).
 * Никогда не бросает: ответ человеку уже готов.
 */
export async function chargeAiUsage(p: {
  userId: string;
  calls: readonly AiUsageCall[];
  admin: boolean;
  billableKinds: readonly string[] | "all";
  /** Вид для журнала, если метка вызова не известна (mcp_hooks для MCP). */
  kind?: UsageLedgerKind;
  turnId?: string | null;
  /** Фоновые вызовы после ответа (память) - в журнал с 0 кредитов. */
  scope?: UsageScope;
  /** Подписка и пакет, уже прочитанные до вызова модели; нет - прочитаем сами. */
  account?: CreditAccount | null;
}): Promise<ChargeInfo | null> {
  try {
    const rate = deps.rate?.() ?? usdRubRate();
    const markup = AI_CREDIT_MARKUP;
    const priced = priceUsage({ calls: p.calls, billableKinds: p.billableKinds, rate, markup });
    const fallbackKind = p.kind ?? "other";
    const rowFor = (c: (typeof priced.perCall)[number], credits: number, balanceAfter: number | null, note: string | null): UsageLedgerRow => ({
      user_id: p.userId,
      turn_id: p.turnId ? p.turnId.slice(0, 80) : null,
      kind: p.kind === "mcp_hooks" ? "mcp_hooks" : ledgerKindFor(c.kind, fallbackKind),
      call_kind: c.kind.slice(0, 60),
      model: (c.model || "unknown").slice(0, 100),
      prompt_tokens: c.promptTokens,
      completion_tokens: c.completionTokens,
      cost_usd: round(c.costUsd, 8),
      cost_rub: round(c.costRub, 6),
      usd_rub_rate: rate,
      markup,
      credits_charged: credits,
      balance_after: balanceAfter,
      note: [note, c.ok ? null : "failed", c.priceKnown ? null : "price_unknown"].filter(Boolean).join(",") || null,
    });
    p.scope?.onLate((call) => {
      const late = priceUsage({ calls: [call], billableKinds: [], rate, markup }).perCall[0]!;
      void deps.insertLedger([rowFor(late, 0, null, "background")]).catch(() => undefined);
    });
    if (!priced.perCall.length) return null;
    let info: ChargeInfo | null = null;
    let charged = 0;
    let balanceAfter: number | null = null;
    let note: string | null = null;
    if (priced.billable) {
      {
        const res = await deps.debit(p.userId, priced.credits, fallbackKind === "mcp_hooks" ? "mcp_hooks" : "oki_chat");
        if (res.ok) {
          charged = priced.credits;
          balanceAfter = res.balance;
          const acc = p.account ?? (await deps.account(p.userId));
          info = { credits: charged, balance: res.balance, ...accountInfo(acc, false) };
        } else {
          note = `debit_failed:${res.reason}`;
          console.error("[oki-credits] debit failed", JSON.stringify({ user: p.userId, reason: res.reason, credits: priced.credits }));
          const acc = await deps.account(p.userId);
          info = { credits: 0, balance: acc?.balance ?? null, ...accountInfo(acc, false) };
        }
      }
    } else {
      note = "free";
    }
    // Списанное - на первой платной строке, остальные вызовы этого ответа - с 0.
    const firstBillable = priced.perCall.findIndex((c) => c.billable);
    const rows = priced.perCall.map((c, i) =>
      rowFor(c, i === firstBillable ? charged : 0, i === firstBillable ? balanceAfter : null, i === firstBillable || !priced.billable ? note : "included"),
    );
    await deps.insertLedger(rows);
    console.info(
      "[oki-credits]",
      JSON.stringify({ user: p.userId, kind: fallbackKind, calls: rows.length, credits: charged, rub: round(priced.costRub * markup, 4), admin: p.admin }),
    );
    return info;
  } catch (e) {
    console.error("[oki-credits] charge failed", e instanceof Error ? e.message : "error");
    return null;
  }
}

/**
 * Доплата за режим «Консилиум» (1.685): обычный ответ уже списан withCharge (1 кредит),
 * здесь списывается разница до цены консилиума. Админ платит так же, как все.
 */
export async function chargeConsiliumExtra(p: {
  userId: string;
  credits: number;
  turnId?: string | null;
  experts: number;
  label?: string;
}): Promise<{ credits: number; balance: number | null } | null> {
  try {
    if (!Number.isInteger(p.credits) || p.credits <= 0) return null;
    const res = await deps.debit(p.userId, p.credits, "oki_consilium");
    const ok = res.ok;
    if (!ok) console.error("[oki-credits] consilium debit failed", JSON.stringify({ user: p.userId, reason: res.reason }));
    const row: UsageLedgerRow = {
      user_id: p.userId,
      turn_id: p.turnId ? p.turnId.slice(0, 80) : null,
      kind: "oki_chat",
      call_kind: "consilium",
      model: "consilium",
      prompt_tokens: 0,
      completion_tokens: 0,
      cost_usd: 0,
      cost_rub: 0,
      usd_rub_rate: deps.rate?.() ?? usdRubRate(),
      markup: AI_CREDIT_MARKUP,
      credits_charged: ok ? p.credits : 0,
      balance_after: ok ? res.balance : null,
      note: ok ? (p.label ?? "consilium") + ":" + p.experts : "debit_failed:" + res.reason,
    };
    await deps.insertLedger([row]).catch(() => undefined);
    const acc = await deps.account(p.userId);
    return { credits: ok ? p.credits : 0, balance: ok ? res.balance : (acc?.balance ?? null) };
  } catch (e) {
    console.error("[oki-credits] consilium charge failed", e instanceof Error ? e.message : "error");
    return null;
  }
}

export type PendingChatModelCharge = {
  target: number;
  turnId: string | null;
  experts: number;
  label: string;
};

/** Итог ответа консилиума: после основного списания берём только разницу и показываем фактически списанную сумму. */
export async function settleChatModelCharge(p: {
  userId: string;
  pending: PendingChatModelCharge;
  base: HelpBilling | null;
  previous?: HelpBilling | undefined;
}): Promise<HelpBilling> {
  const previousCredits = p.previous?.credits ?? 0;
  const already = previousCredits + (p.base?.credits ?? 0);
  const extra = consiliumExtraCredits(p.pending.target, already);
  console.info("[chat-model]", JSON.stringify({ choice: p.pending.label, target: p.pending.target, already, extra }));
  let charged: { credits: number; balance: number | null } | null = null;
  if (extra > 0) {
    charged = await chargeConsiliumExtra({
      userId: p.userId,
      credits: extra,
      turnId: p.pending.turnId,
      experts: p.pending.experts,
      label: p.pending.label,
    });
  }
  let details: Omit<HelpBilling, "credits" | "balance"> | HelpBilling | null | undefined = p.base ?? p.previous;
  let extraBalance: number | null = null;
  if (!details) {
    const acc = await deps.account(p.userId).catch(() => null);
    details = accountInfo(acc, false);
    extraBalance = acc?.balance ?? null;
  }
  const balance =
    charged && charged.credits > 0
      ? charged.balance
      : (p.base?.balance ?? charged?.balance ?? p.previous?.balance ?? extraBalance);
  return {
    ...(details ?? {}),
    credits: already + (charged?.credits ?? 0),
    balance,
  };
}
