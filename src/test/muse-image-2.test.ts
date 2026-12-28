import { describe, expect, it } from "vitest";
import { CONTENT_MODELS, contentModel, defaultSettings, estimateCost, maxSlotItems } from "@/lib/content-models";
import { KIE_MODEL_IDS, buildKieTask } from "@/lib/kie-client.server";
import { PROVIDER_OFFERS, MODEL_PRICING_TIER, getModelPricingTier } from "@/lib/providers/provider-routes";
import { calculateClientCredits, resolveBestOffer } from "@/lib/providers/generation-pricing";
import { buildPublicCreditsPricingCatalog } from "@/lib/credits-pricing-catalog";
import { historyModelName } from "@/lib/generation-history";
import { kieAdapter } from "@/lib/providers/adapters/kie.adapter";
import { ru } from "@/lib/cabinet-i18n/ru";

const ALLOWED_INPUT = new Set(["prompt", "aspect_ratio", "resolution", "output_format", "images", "image_size"]);

function body(patch: Partial<Parameters<typeof buildKieTask>[0]> = {}) {
  const r = buildKieTask({ model: "muse-image-2", prompt: "постер с надписью", aspect: "9:16", params: { size: "2K" }, refs: {}, ...patch });
  if (!r.ok) throw new Error("build failed: " + r.error);
  return r.body;
}

function expectCleanInput(input: Record<string, unknown>) {
  for (const k of Object.keys(input)) expect(ALLOWED_INPUT.has(k)).toBe(true);
  expect(input).not.toHaveProperty("n");
  expect(input).not.toHaveProperty("model");
  for (const k of ["aspect_ratio", "resolution", "output_format"]) {
    if (k in input) expect(input[k]).not.toBe("");
  }
}

describe("Muse Image 2.0", () => {
  it("есть в каталоге картинок: 1K и 2K, до 10 референсов", () => {
    const m = CONTENT_MODELS.find((x) => x.id === "muse-image-2")!;
    expect(m.group).toBe("image");
    expect(m.name).toBe("Muse Image 2.0");
    expect(m.sizes).toEqual(["1K", "2K"]);
    expect(maxSlotItems(m, "refs")).toBe(10);
    expect(m.later).toBeUndefined();
    expect(KIE_MODEL_IDS["muse-image-2"]).toBe("muse/image-2-0");
    expect(kieAdapter.supportsModel("muse-image-2")).toBe(true);
    expect(ru.myContent.modelDesc["muse-image-2"]).toBeTruthy();
    expect(historyModelName("muse-image-2")).toBe("Muse Image 2.0");
  });

  it("текст в картинку: model muse/image-2-0, без лишних полей", () => {
    const b = body();
    expect(b.model).toBe("muse/image-2-0");
    expect(b.input).toEqual({ prompt: "постер с надписью", aspect_ratio: "9:16", resolution: "2K", output_format: "png" });
    expectCleanInput(b.input);
  });

  it("пустые aspect и неизвестный размер не дают пустых строк и 4K", () => {
    const b = body({ aspect: "", params: { size: "4K" } });
    expect(b.input).not.toHaveProperty("aspect_ratio");
    expect(b.input["resolution"]).toBe("1K");
    expectCleanInput(b.input);
    const odd = body({ aspect: "7:1" });
    expect(odd.input).not.toHaveProperty("aspect_ratio");
    expectCleanInput(odd.input);
  });

  it("референсы уходят в images, не больше 10, только публичные http(s)", () => {
    const urls = Array.from({ length: 12 }, (_, i) => `https://cdn.example.com/${i + 1}.jpg`);
    const b = body({ refs: { refs: [...urls, "data:image/png;base64,AAAA"] } });
    expect(b.input["images"]).toEqual(urls.slice(0, 10));
    expectCleanInput(b.input);
    const bad = body({ refs: { refs: ["storage://u/a.png", "data:image/png;base64,AAAA"] } });
    expect(bad.input).not.toHaveProperty("images");
    const none = body({ refs: {} });
    expect(none.input).not.toHaveProperty("images");
  });

  it("пустой промпт не отправляется", () => {
    expect(buildKieTask({ model: "muse-image-2", prompt: "   ", aspect: "1:1", params: {}, refs: {} })).toEqual({ ok: false, error: "unavailable" });
  });

  it("цена: закупка $0.005, базовая наценка 2.0x, 1 кредит за 1K и 2K, списание по той же цене", () => {
    expect(MODEL_PRICING_TIER["muse-image-2"]).toBe("base");
    expect(getModelPricingTier("muse-image-2", "2K")).toBe("base");
    const offers = PROVIDER_OFFERS.filter((o) => o.modelId === "muse-image-2");
    expect(offers.map((o) => [o.provider, o.variant, o.costUsd])).toEqual([
      ["kie", "1K", 0.005],
      ["kie", "2K", 0.005],
    ]);
    for (const variant of ["1K", "2K"]) {
      const best = resolveBestOffer("muse-image-2", { variant }, ["kie", "fal", "reapi", "runware", "poyo"])!;
      expect(best.provider).toBe("kie");
      expect(calculateClientCredits(best, undefined, 100)).toBe(1);
    }
    const m = contentModel("muse-image-2");
    expect(estimateCost(m, { ...defaultSettings(m), size: "1K" })).toBe(1);
    expect(estimateCost(m, { ...defaultSettings(m), size: "2K" })).toBe(1);
    expect(estimateCost(m, { ...defaultSettings(m), size: "2K", count: 3 })).toBe(3);
  });

  it("публичный прайс показывает Muse Image 2.0 по 1 кредиту без названий провайдеров", () => {
    const payload = buildPublicCreditsPricingCatalog({ activeProviders: ["kie"] });
    const images = payload.categories.find((c) => c.id === "image")!;
    const rows = images.items.filter((i) => i.modelId === "muse-image-2");
    expect(rows.map((r) => [r.variant, r.creditsPerUnit])).toEqual([
      ["1K", 1],
      ["2K", 1],
    ]);
    expect(JSON.stringify(payload)).not.toMatch(/kie\.ai|Kie\.ai|fal\.ai|runware|reapi/i);
  });
});
