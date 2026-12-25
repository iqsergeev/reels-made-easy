import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync("drizzle/migrations/0111_referral_personal_percent.sql", "utf8");

describe("персональная реферальная ставка (0111)", () => {
  it("добавляет nullable-колонку персональной ставки", () => {
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS reward_percent_override integer/);
  });
  it("начисление берёт персональную ставку, иначе общую", () => {
    expect(sql).toMatch(/coalesce\(r\.reward_percent_override, p_percent\) INTO v_percent/);
    expect(sql).toMatch(/round\(round\(p_amount, 2\) \* v_percent \/ 100\.0, 2\), v_percent,/);
  });
  it("по-прежнему только первая оплата подписки", () => {
    expect(sql).toMatch(/p_event_type IS DISTINCT FROM 'payment.success'/);
  });
  it("сводка показывает персональную ставку", () => {
    expect(sql).toMatch(/coalesce\(r\.reward_percent_override, r\.reward_percent\)/);
  });
});
