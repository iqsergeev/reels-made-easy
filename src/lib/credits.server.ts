/**
 * Баланс кредитов на сервере: ленивое создание строки, сброс на новый месяц, списание.
 * Пишет только сервер (service_role). С 1.482 debitCredits зовёт только oki-billing.server.ts
 * (ответы OKI в чате и генерация хуков через MCP) и content.functions.ts.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { hasActiveSubscription } from "./subscription";
import { addMonth, allowanceForPlan, rollPeriod, type CreditPlan, type CreditsSummary } from "./credits";

type CreditsRow = {
  user_id: string;
  monthly_allowance: number;
  balance: number;
  topup_balance?: number;
  period_start: string;
  period_end: string;
};

const COLS = "user_id, monthly_allowance, balance, topup_balance, period_start, period_end";

export async function creditPlanFor(db: SupabaseClient, userId: string, now = Date.now()): Promise<CreditPlan> {
  const { data, error } = await db
    .from("profiles")
    .select("subscription_status, subscription_expires_at, lava_contract_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error("Cannot verify credit plan");
  if (data?.lava_contract_id && process.env["LAVA_BACKINGS_OFFER_ID"]) {
    const { data: receipt, error: readError } = await db
      .from("verified_production_purchases")
      .select("offer_id")
      .eq("user_id", userId)
      .eq("contract_id", data.lava_contract_id)
      .maybeSingle();
    if (readError) throw new Error("Cannot verify subscription");
    if (receipt && receipt.offer_id !== process.env["LAVA_FULL_OFFER_ID"]) return "free";
  }
  return hasActiveSubscription(
    (data as { subscription_status: string; subscription_expires_at: string | null } | null) ?? null,
    now,
  )
    ? "paid"
    : "free";
}

function toSummary(row: CreditsRow): CreditsSummary {
  const monthlyBalance = Math.max(0, Number(row.balance ?? 0));
  const topupBalance = Math.max(0, Number(row.topup_balance ?? 0));
  return {
    balance: monthlyBalance + topupBalance,
    allowance: row.monthly_allowance,
    periodEnd: row.period_end,
    monthlyBalance,
    topupBalance,
  };
}

/**
 * Что сделать со строкой при чтении:
 * - период кончился - новый период, месячный баланс = пакет подписки (topup_balance не сгорает и не трогается);
 * - пакет подписки сменился (подключил или закончил подписку) - месячный баланс сдвигаем на разницу, не ниже нуля.
 * null - менять нечего.
 */
export function nextCreditsState(
  row: CreditsRow,
  allowance: number,
  now: Date,
): { monthly_allowance: number; balance: number; period_start: string; period_end: string } | null {
  const { start, end, rolled } = rollPeriod(new Date(row.period_start), new Date(row.period_end), now);
  if (rolled) {
    return {
      monthly_allowance: allowance,
      balance: allowance,
      period_start: start.toISOString(),
      period_end: end.toISOString(),
    };
  }
  if (row.monthly_allowance !== allowance) {
    return {
      monthly_allowance: allowance,
      balance: Math.max(0, row.balance + (allowance - row.monthly_allowance)),
      period_start: row.period_start,
      period_end: row.period_end,
    };
  }
  return null;
}

/** Баланс этого пользователя; строку создаёт при первом чтении. */
export async function ensureUserCredits(db: SupabaseClient, userId: string, now = new Date()): Promise<CreditsSummary> {
  const allowance = allowanceForPlan(await creditPlanFor(db, userId, now.getTime()));
  const { data: existing, error } = await db.from("user_credits").select(COLS).eq("user_id", userId).maybeSingle();
  if (error) throw new Error(`user_credits read failed: ${error.message}`);
  if (!existing) {
    const fresh = {
      user_id: userId,
      monthly_allowance: allowance,
      balance: allowance,
      topup_balance: 0,
      period_start: now.toISOString(),
      period_end: addMonth(now).toISOString(),
      updated_at: now.toISOString(),
    };
    // ignoreDuplicates: две вкладки сразу - вторая не перезапишет первую.
    const { error: insErr } = await db.from("user_credits").upsert(fresh, { onConflict: "user_id", ignoreDuplicates: true });
    if (insErr) throw new Error(`user_credits insert failed: ${insErr.message}`);
    const { data: again } = await db.from("user_credits").select(COLS).eq("user_id", userId).maybeSingle();
    return toSummary((again as CreditsRow | null) ?? fresh);
  }
  const row = existing as CreditsRow;
  const next = nextCreditsState(row, allowance, now);
  if (!next) return toSummary(row);
  const { error: upErr } = await db
    .from("user_credits")
    .update({ ...next, updated_at: now.toISOString() })
    .eq("user_id", userId)
    .eq("period_end", row.period_end);
  if (upErr) throw new Error(`user_credits update failed: ${upErr.message}`);
  return toSummary({ ...row, ...next });
}

export type DebitResult = { ok: true; balance: number } | { ok: false; reason: "insufficient" | "invalid" | "error" };

/**
 * Списать кредиты атомарно (функция БД debit_user_credits): сначала тратится месячный пакет,
 * затем несгораемый topup_balance. Баланс не уходит в минус, каждое списание пишется в credit_ledger.
 */
export async function debitCredits(
  db: SupabaseClient,
  userId: string,
  amount: number,
  reason: string,
): Promise<DebitResult> {
  if (!Number.isInteger(amount) || amount <= 0 || !userId) return { ok: false, reason: "invalid" };
  await ensureUserCredits(db, userId);
  const { data, error } = await db.rpc("debit_user_credits", {
    p_user_id: userId,
    p_amount: amount,
    p_reason: (reason || "debit").slice(0, 200),
  });
  if (error) return { ok: false, reason: "error" };
  if (data === null || data === undefined) return { ok: false, reason: "insufficient" };
  return { ok: true, balance: Number(data) };
}

/**
 * Вернуть кредиты на баланс пользователя (например, при сбое генерации контента)
 * и записать положительную строку в credit_ledger.
 * Использует оптимистичную блокировку по текущему balance, чтобы не потерять параллельные списания.
 */
export async function refundCredits(
  db: SupabaseClient,
  userId: string,
  amount: number,
  reason: string,
): Promise<DebitResult> {
  if (!Number.isInteger(amount) || amount <= 0 || !userId) return { ok: false, reason: "invalid" };
  await ensureUserCredits(db, userId);
  const safeReason = (reason || "refund").slice(0, 200);
  for (let attempt = 0; attempt < 4; attempt++) {
    const { data: row, error: readErr } = await db
      .from("user_credits")
      .select("balance, topup_balance")
      .eq("user_id", userId)
      .maybeSingle();
    if (readErr || !row) return { ok: false, reason: "error" };
    const current = Number((row as { balance: number; topup_balance?: number }).balance);
    const topup = Math.max(0, Number((row as { balance: number; topup_balance?: number }).topup_balance ?? 0));
    if (!Number.isFinite(current)) return { ok: false, reason: "error" };
    const nextBalance = current + amount;
    const totalAfter = nextBalance + topup;
    const { data: updated, error: upErr } = await db
      .from("user_credits")
      .update({ balance: nextBalance, updated_at: new Date().toISOString() })
      .eq("user_id", userId)
      .eq("balance", current)
      .select("balance")
      .maybeSingle();
    if (upErr) return { ok: false, reason: "error" };
    if (updated) {
      await db.from("credit_ledger").insert({
        user_id: userId,
        delta: amount,
        reason: safeReason,
        balance_after: totalAfter,
      });
      return { ok: true, balance: totalAfter };
    }
  }
  return { ok: false, reason: "error" };
}
