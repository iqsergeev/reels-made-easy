import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync("drizzle/migrations/0112_referral_recurring_rewards.sql", "utf8");

describe("реферальные начисления с продлений подписки (0112)", () => {
  it("персональный флаг выключен по умолчанию", () => {
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS reward_recurring boolean NOT NULL DEFAULT false/);
  });
  it("продление начисляется только блогеру с флагом", () => {
    expect(sql).toMatch(/p_event_type = 'subscription.recurring.payment.success'/);
    expect(sql).toMatch(/IF v_recurring AND NOT coalesce\(v_reward_recurring, false\) THEN RETURN 'not_first'; END IF;/);
  });
  it("первая оплата по-прежнему одна на приглашённого", () => {
    expect(sql).toMatch(/referral_ledger_one_first_accrual_per_friend[\s\S]*WHERE entry_type = 'accrual' AND NOT is_recurring/);
    expect(sql).toMatch(/IF NOT v_recurring AND EXISTS/);
  });
  it("флаг включён только партнёру", () => {
    const updates = sql.match(/UPDATE public\.referrers[^;]+;/g) ?? [];
    expect(updates).toHaveLength(1);
    expect(updates[0]).toContain("reward_recurring = true WHERE email = 'ivan.shikarniy@yandex.ru'");
  });
});
