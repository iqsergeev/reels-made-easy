import { describe, expect, it } from "vitest";
import { KIE_PRICES, kiePriceRow, kiePriceX2AppCredits, kiePriceX2KieCredits, kiePriceX2Usd } from "@/lib/kie-prices";
import { KIE_MODEL_IDS } from "@/lib/kie-client.server";

describe("kie-prices: таблица цен x2 от Kie.ai", () => {
  it("покрывает все модели, которые уходят в Kie.ai", () => {
    const ours = new Set(KIE_PRICES.map((r) => r.ourId));
    for (const id of Object.keys(KIE_MODEL_IDS)) expect(ours.has(id)).toBe(true);
    const kieIds = new Set(KIE_PRICES.map((r) => r.kieId));
    for (const k of Object.values(KIE_MODEL_IDS)) expect(kieIds.has(k)).toBe(true);
    expect(kieIds.has("gpt-image-2-image-to-image")).toBe(true);
  });

  it("кредиты Kie соответствуют долларам (1 кредит Kie = $0.005)", () => {
    for (const r of KIE_PRICES) expect(Math.abs(r.kieCredits * 0.005 - r.kieUsd)).toBeLessThan(0.0006);
  });

  it("считает x2", () => {
    const lite = kiePriceRow("nano-banana-2-lite", "1K")!;
    expect(kiePriceX2Usd(lite)).toBe(0.04);
    expect(kiePriceX2KieCredits(lite)).toBe(8);
    expect(kiePriceX2AppCredits(lite, 1, 100)).toBe(4);
    const pro4k = kiePriceRow("nano-banana-pro", "4k")!;
    expect(kiePriceX2AppCredits(pro4k, 1, 100)).toBe(24);
    const avatar = kiePriceRow("kling-avatar", "Standard 720p")!;
    expect(kiePriceX2Usd(avatar)).toBe(0.101);
    expect(kiePriceX2AppCredits(avatar, 10, 100)).toBe(101);
  });
});
