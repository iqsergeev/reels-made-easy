import { describe, expect, it } from "vitest";
import { z } from "zod";
import { OKI_COUNTER_FROM, OKI_INPUT_MAX } from "@/lib/oki-input";

describe("лимит запроса к OKI - 20 000 символов", () => {
  const question = z.string().trim().min(1).max(OKI_INPUT_MAX);
  it("константа поднята до 20 000, счётчик ближе к лимиту", () => {
    expect(OKI_INPUT_MAX).toBe(20000);
    expect(OKI_COUNTER_FROM).toBeLessThan(OKI_INPUT_MAX);
    expect(OKI_COUNTER_FROM).toBeGreaterThan(2000);
  });
  it("принимает 20 000 символов и отклоняет 20 001", () => {
    expect(question.safeParse("а".repeat(20000)).success).toBe(true);
    expect(question.safeParse("а".repeat(5000)).success).toBe(true);
    expect(question.safeParse("а".repeat(20001)).success).toBe(false);
  });
});
