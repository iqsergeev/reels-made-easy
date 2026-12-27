import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { REFERRAL_CONFIG } from "@/lib/referral-config";
import { referralReward } from "@/lib/referral";

const sql = readFileSync("drizzle/migrations/0116_referral_15_all_renewals.sql", "utf8");
const fn = sql.slice(
  sql.indexOf("CREATE OR REPLACE FUNCTION public.record_referral_first_payment"),
  sql.indexOf("-- Сводка"),
);

/** Ставка начисления так же, как в базе: персональная, иначе общая из конфига. */
function rate(override: number | null): number {
  return override ?? REFERRAL_CONFIG.rewardPercent;
}

describe("реферальная программа 15% и продления для всех (0116)", () => {
  it("базовая ставка обычного блогера - 15%", () => {
    expect(REFERRAL_CONFIG.rewardPercent).toBe(15);
  });

  it("15% обычному рефереру с первой оплаты подписки", () => {
    expect(fn).toMatch(/p_event_type IS DISTINCT FROM 'payment.success'/);
    expect(referralReward(1590, rate(null))).toBe(238.5);
    expect(referralReward(4990, rate(null))).toBe(748.5);
  });

  it("15% обычному рефереру с повторного продления подписки, в том числе после 90 дней", () => {
    expect(fn).toMatch(
      /IF p_event_type = 'subscription.recurring.payment.success' THEN\s+v_recurring := true;/,
    );
    // Флаг reward_recurring больше не отсекает продления обычных блогеров.
    expect(fn).not.toMatch(
      /IF v_recurring AND NOT coalesce\(v_reward_recurring, false\) THEN RETURN 'not_first'/,
    );
    // Окно первой оплаты не ограничивает продления.
    expect(fn).toMatch(
      /IF NOT v_recurring AND coalesce\(p_paid_at, now\(\)\) > v_ref.created_at \+ make_interval\(days => p_payment_window_days\)/,
    );
    expect(referralReward(1590, rate(null))).toBe(238.5);
  });

  it("холд 14 дней и одно начисление на платёж сохраняются", () => {
    expect(REFERRAL_CONFIG.holdDays).toBe(14);
    expect(fn).toMatch(/now\(\) \+ make_interval\(days => p_hold_days\)/);
    expect(fn).toMatch(/l\.payment_id = p_payment_id AND l\.entry_type = 'accrual'/);
  });

  it("30% сохраняется у партнёра с персональной ставкой, в том числе с продлений", () => {
    expect(fn).toMatch(/coalesce\(r\.reward_percent_override, p_percent\)/);
    expect(referralReward(1590, rate(30))).toBe(477);
    expect(sql).not.toMatch(/reward_percent_override\s*=/);
    expect(sql).not.toMatch(/UPDATE public\.referral_ledger/);
  });

  it("дефолт колонки 20 заменён на 15, продления включены всем", () => {
    expect(sql).toMatch(/ALTER COLUMN reward_percent SET DEFAULT 15/);
    expect(sql).toMatch(/ALTER COLUMN reward_recurring SET DEFAULT true/);
    expect(sql).toMatch(
      /UPDATE public\.referrers SET reward_percent = 15 WHERE reward_percent = 20;/,
    );
    expect(sql).toMatch(
      /UPDATE public\.referrers SET reward_recurring = true WHERE NOT reward_recurring;/,
    );
  });

  it("сводка отдаёт фактическую ставку блогера и продления для всех", () => {
    const summary = sql.slice(sql.indexOf("CREATE OR REPLACE FUNCTION public.referral_summary_v2"));
    expect(summary).toMatch(/coalesce\(r\.reward_percent_override, r\.reward_percent\)/);
  });

  it("докупка пакетов кредитов не доходит до реферального начисления", () => {
    const webhook = readFileSync("src/lib/lava-webhook.server.ts", "utf8");
    const topup = webhook.slice(
      webhook.indexOf("deps.applyCreditTopup({"),
      webhook.indexOf(
        'return new Response("OK", { status: 200 });',
        webhook.indexOf("deps.applyCreditTopup({"),
      ),
    );
    expect(topup).not.toMatch(/rewardReferrer|onPaid/);
  });
});

describe("тексты реферальной программы без «повторные платежи не оплачиваются»", () => {
  const files = [
    "src/lib/cabinet-i18n/ru.ts",
    "src/lib/cabinet-i18n/en.ts",
    "src/components/cabinet/ReferralScreen.tsx",
    "src/lib/landing-content.ts",
    "src/lib/guides-content.ts",
    "src/lib/support.server.ts",
    "src/lib/cabinet-help.ts",
  ];
  it("фраза и её аналоги убраны", () => {
    for (const f of files) {
      const text = readFileSync(f, "utf8");
      expect(text, f).not.toMatch(/повторные платежи не оплачиваются/i);
      expect(text, f).not.toMatch(/Продления не начисляются/);
      expect(text, f).not.toMatch(/с продлений его нет/);
      expect(text, f).not.toMatch(/renewals don't count/);
    }
  });
  it("в текстах программы нет прежних 20%", () => {
    for (const f of files) {
      const text = readFileSync(f, "utf8");
      expect(text, f).not.toMatch(
        /(реферал|пригласи друга|партнёрск|partner program|invite a friend)[^\n]{0,200}20%/i,
      );
      expect(text, f).not.toMatch(/20%[^\n]{0,120}(каждой его оплаты|every payment)/i);
    }
  });
  it("экран показывает фактическую ставку, а не захардкоженные 15", () => {
    const screen = readFileSync("src/components/cabinet/ReferralScreen.tsx", "utf8");
    expect(screen).toMatch(/const percent = summary\?\.percent \?\? REFERRAL_REWARD_PERCENT;/);
    expect(screen).toMatch(/r\.leadRecurring\(percent\)/);
  });
});
