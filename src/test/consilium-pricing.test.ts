import { describe, expect, it } from "vitest";
import { creditsForPurchase, normalizeChatModel, purchaseCostUsd } from "@/lib/consilium-pricing";

describe("выбор нейросети в чате: цены x2 от закупки", () => {
  it("по умолчанию и при неизвестном значении - Консилиум", () => {
    expect(normalizeChatModel(undefined)).toBe("consilium");
    expect(normalizeChatModel("whatever")).toBe("consilium");
    expect(normalizeChatModel("own")).toBe("own");
    expect(normalizeChatModel("claude-opus-5-6")).toBe("claude-opus-5-6");
  });

  it("одиночная модель: фактические токены x закупочная цена x 2, минимум 1", () => {
    // Grok 4.7: 3000 входа x 0.8 + 800 выхода x 2.4 = 0.00432 $ = 0.432 руб x 2 = 0.864 -> 1
    expect(creditsForPurchase([{ model: "grok-4.7", promptTokens: 3000, completionTokens: 800, ok: true }])).toBe(1);
    // GPT-6.3 Astra: 6000 x 2.4 + 2000 x 12 = 0.0384 $ = 3.84 руб x 2 = 7.68 -> 8
    expect(creditsForPurchase([{ model: "gpt-6.3-astra", promptTokens: 6000, completionTokens: 2000, ok: true }])).toBe(8);
  });

  it("Консилиум: сумма закупки всех участников и синтеза x 2", () => {
    const calls = [
      { model: "gpt-6-astra", promptTokens: 5000, completionTokens: 800, ok: true }, // черновик OKI
      { model: "gpt-6-astra", promptTokens: 3000, completionTokens: 500, ok: true },
      { model: "claude-opus-5-6", promptTokens: 3000, completionTokens: 500, ok: true },
      { model: "gemini-3.1-pro", promptTokens: 3000, completionTokens: 500, ok: true },
      { model: "grok-4.7", promptTokens: 6000, completionTokens: 1200, ok: true },
    ];
    const usd = purchaseCostUsd(calls);
    expect(creditsForPurchase(calls)).toBe(Math.max(1, Math.ceil(usd * 100 * 2 - 1e-9)));
    expect(creditsForPurchase(calls)).toBeGreaterThanOrEqual(6);
  });

  it("неудачные вызовы не входят в цену", () => {
    expect(purchaseCostUsd([{ model: "claude-opus-5-6", promptTokens: 9000, completionTokens: 9000, ok: false }])).toBe(0);
  });
});
