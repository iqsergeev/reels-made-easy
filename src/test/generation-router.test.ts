import { describe, expect, it, vi } from "vitest";
import { contentModel, defaultSettings, estimateCost, estimateRoutedCost } from "@/lib/content-models";
import { generationFingerprint, regenerationInput, runLiveContentGeneration } from "@/lib/content.functions";
import {
  MODEL_PRICING_TIER,
  PROVIDER_OFFERS,
  getMarkupMultiplier,
  getModelPricingTier,
} from "@/lib/providers/provider-routes";
import { buildPublicCreditsPricingCatalog } from "@/lib/credits-pricing-catalog";
import {
  CLIENT_PRICE_FLOOR_RATIO,
  MAX_CLIENT_DISCOUNT,
  MAX_FALLBACK_COST_RATIO,
  applyClientDiscountFloor,
  buildRoutingDecision,
  calculateClientCredits,
  calculateTotalClientCredits,
  comparePricingWithLegacy,
  generationUsdRubRate,
  resolveBestOffer,
} from "@/lib/providers/generation-pricing";
import {
  getActiveProviders,
  getRoutedTask,
  isAnyGenerationProviderConfigured,
  resolveProviderForTask,
  routeAndCreateTask,
  DEFAULT_ADAPTERS,
} from "@/lib/providers/generation-router.server";
import {
  extractFalBaseAppPath,
  falAdapter,
  formatFalStoredTaskId,
  parseFalStoredTaskId,
} from "@/lib/providers/adapters/fal.adapter";
import { reapiAdapter } from "@/lib/providers/adapters/reapi.adapter";
import { poyoAdapter } from "@/lib/providers/adapters/poyo.adapter";
import { apimartAdapter } from "@/lib/providers/adapters/apimart.adapter";
import { runwareAdapter } from "@/lib/providers/adapters/runware.adapter";
import type { ProviderAdapter, ProviderOffer } from "@/lib/providers/types";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("MODEL_PRICING_TIER & markup rules (2.0x base / 2.5x top)", () => {
  it("marks top models as 2.5x and base models as 2.0x", () => {
    expect(getModelPricingTier("seedance-2-5", "720p")).toBe("top");
    expect(getModelPricingTier("seedance-2-6", "1080p")).toBe("top");
    expect(getModelPricingTier("happywan-prime", "720p")).toBe("top");
    expect(getModelPricingTier("nano-banana-pro", "2K")).toBe("top");
    expect(getModelPricingTier("gpt-image-2", "4K")).toBe("top");

    // GPT Image 2 1K/2K остаются базовыми 2.0x
    expect(getModelPricingTier("gpt-image-2", "1K")).toBe("base");
    expect(getModelPricingTier("gpt-image-2", "2K")).toBe("base");
    expect(getModelPricingTier("nano-banana-2", "1K")).toBe("base");
    expect(getModelPricingTier("muse-video-2", "720p")).toBe("base");
    expect(getModelPricingTier("happywan", "720p")).toBe("base");
    expect(getModelPricingTier("google-omni-flash", "720p")).toBe("base");
    expect(getModelPricingTier("kling-avatar", "720p")).toBe("base");

    expect(getMarkupMultiplier("base")).toBe(2.0);
    expect(getMarkupMultiplier("top")).toBe(2.5);
    expect(Object.keys(MODEL_PRICING_TIER)).toHaveLength(15);
  });

  it("calculates client credits with 2.0x/2.5x markup and 80% floor (max 20% discount)", () => {
    // Base: muse-video-2 baseline 6 кр/с -> 80% floor = round(4.8) = 5 кр/с (reAPI raw = 2 кр/с)
    const museReapi = resolveBestOffer("muse-video-2", { variant: "720p" }, ["kie", "reapi", "fal"])!;
    expect(museReapi.provider).toBe("reapi");
    expect(calculateClientCredits(museReapi, undefined, 100)).toBe(5);
    // Без базового пола (baseline = null) чистая закупка * 2.0 = 2 кр/с
    expect(calculateClientCredits(museReapi, undefined, 100, null)).toBe(2);

    // Top: nano-banana-pro 4K baseline 24 кр -> 80% floor = round(19.2) = 19 кр (reAPI raw = 7.5 -> 8 кр)
    const nbProReapi = resolveBestOffer("nano-banana-pro", { variant: "4K" }, ["kie", "reapi", "fal"])!;
    expect(nbProReapi.provider).toBe("reapi");
    expect(calculateClientCredits(nbProReapi, undefined, 100)).toBe(19);
    expect(calculateClientCredits(nbProReapi, undefined, 100, null)).toBe(8);

    // Top: gpt-image-2 1K baseline 6 -> floor 5; 4K baseline 16 -> floor 13
    const gpt1k = resolveBestOffer("gpt-image-2", { variant: "1K" }, ["kie", "reapi"])!;
    const gpt4k = resolveBestOffer("gpt-image-2", { variant: "4K" }, ["kie", "reapi"])!;
    expect(calculateClientCredits(gpt1k, undefined, 100)).toBe(5);
    expect(calculateClientCredits(gpt4k, undefined, 100)).toBe(13);

    // Top: reAPI seedance-2-5 720p baseline 63 -> floor round(50.4) = 50; raw $0.20 * 100 * 2.5 = 50 кр/с
    const sd25 = resolveBestOffer("seedance-2-5", { variant: "720p" }, ["kie", "reapi", "fal"])!;
    expect(sd25.provider).toBe("reapi");
    expect(calculateClientCredits(sd25, undefined, 100)).toBe(50);

    // Custom FX rate USD_TO_RUB = 95
    expect(generationUsdRubRate({ USD_TO_RUB: "95" })).toBe(95);
    expect(generationUsdRubRate({ AI_USD_RUB_RATE: "92.5" })).toBe(92.5);
    expect(generationUsdRubRate({})).toBe(100);
    // baseline 4 -> floor round(3.2) = 3; $0.015 * 95 * 2.0 = 2.85 -> 3 кр
    const nbLite = resolveBestOffer("nano-banana-2-lite", { variant: "1K" }, ["kie", "reapi"])!;
    expect(calculateClientCredits(nbLite, "base", 95)).toBe(3);
  });

  it("enforces 20% max discount floor (80% of baseline) across drop, moderate discount and price increase", () => {
    expect(MAX_CLIENT_DISCOUNT).toBe(0.2);
    expect(CLIENT_PRICE_FLOOR_RATIO).toBe(0.8);

    // Кейс 1: закупка упала на 90% (baseline 100, закупка * markup = 10) -> пол 80% от базовой = 80
    expect(applyClientDiscountFloor(10, 100)).toBe(80);
    const deepDropOffer: ProviderOffer = {
      provider: "reapi",
      modelId: "custom-model",
      providerModelId: "custom-model",
      variant: "720p",
      unit: "second",
      costUsd: 0.05, // 0.05 * 100 * 2.0 = 10 кр при базовой 100 кр (скидка 90%)
      priority: 50,
    };
    expect(calculateClientCredits(deepDropOffer, "base", 100, 100)).toBe(80);

    // Кейс 2: закупка даёт скидку 10% (baseline 100, закупка * markup = 90) -> отдаём 90%
    expect(applyClientDiscountFloor(90, 100)).toBe(90);
    const mildDropOffer: ProviderOffer = {
      ...deepDropOffer,
      costUsd: 0.45, // 0.45 * 100 * 2.0 = 90 кр при базовой 100 кр (скидка 10%)
    };
    expect(calculateClientCredits(mildDropOffer, "base", 100, 100)).toBe(90);

    // Кейс 3: закупка выросла -> цена поднимается по 2.0x (base) и 2.5x (top)
    expect(applyClientDiscountFloor(130, 100)).toBe(130);
    const risingOffer: ProviderOffer = {
      ...deepDropOffer,
      costUsd: 0.65, // base 2.0x = 130 кр, top 2.5x = 163 кр
    };
    expect(calculateClientCredits(risingOffer, "base", 100, 100)).toBe(130);
    expect(calculateClientCredits(risingOffer, "top", 100, 100)).toBe(163);
  });

  it("builds public daily credits pricing catalog without leaking provider names or forbidden words", () => {
    const payload = buildPublicCreditsPricingCatalog({
      activeProviders: ["kie", "fal", "reapi"],
      fxRate: 100,
      now: new Date("2026-12-28T09:00:00+03:00"),
    });
    expect(payload.asOfDateMsk).toBe("2026-12-28");
    expect(payload.asOfLabel.ru).toBe("28 декабря 2026");
    expect(payload.categories.map((c) => c.id)).toEqual(["video", "image", "avatar", "assistant"]);
    const rawJson = JSON.stringify(payload);
    expect(rawJson).not.toMatch(/\b(kie|fal|reapi|poyo|apimart|runware|higgsfield|zernio)\b/i);
    expect(rawJson).not.toMatch(/тариф|Цех|Производство|Контент-завод/i);
  });

  it("picks cheapest active provider per model across Kie, reAPI, PoYo, fal", () => {
    const all = ["kie", "fal", "reapi", "poyo", "apimart", "runware"] as const;

    expect(resolveBestOffer("google-omni-flash", { variant: "720p" }, all)?.provider).toBe("kie");
    expect(resolveBestOffer("happywan", { variant: "720p" }, all)?.provider).toBe("poyo");
    expect(resolveBestOffer("kling-avatar", { variant: "720p" }, all)?.provider).toBe("poyo");
    expect(resolveBestOffer("muse-video-2", { variant: "720p" }, all)?.provider).toBe("reapi");
    expect(resolveBestOffer("seedance-2-6", { variant: "720p" }, all)?.provider).toBe("reapi");

    // If reAPI and PoYo are not active, falls back to Kie (cheaper than fal)
    expect(resolveBestOffer("muse-video-2", { variant: "720p" }, ["kie", "fal"])?.provider).toBe("kie");
    expect(resolveBestOffer("happywan", { variant: "720p" }, ["kie", "fal"])?.provider).toBe("kie");
  });

  it("computes total video/image/avatar credits via estimateRoutedCost", () => {
    const sd25 = contentModel("seedance-2-5");
    const settings = { ...defaultSettings(sd25), duration: 5, videoQuality: "720p" };
    // baseline 63 * 5 = 315 -> 80% floor = round(252) = 252 кр (reAPI raw = 250 кр)
    expect(estimateRoutedCost(sd25, settings, ["kie", "reapi", "fal"], 100)).toBe(252);
    // Legacy estimateCost remains unchanged (63 * 5 = 315)
    expect(estimateCost(sd25, settings)).toBe(315);

    const hw = contentModel("happywan");
    const hwOffer = resolveBestOffer("happywan", { variant: "720p" }, ["kie", "poyo"])!;
    // poyo $0.08/s * (5 + 4)s * 100 * 2.0 = 144 кр
    expect(calculateTotalClientCredits(hwOffer, { duration: 5, inputVideoSeconds: 4 }, "base", 100)).toBe(144);
  });

  it("builds full legacy vs dynamic pricing comparison report for all 15 models", () => {
    const rows = comparePricingWithLegacy(["kie", "fal", "reapi"], 100);
    const uniqueModels = new Set(rows.map((r) => r.modelId));
    expect(uniqueModels.size).toBe(15);
    expect(rows.length).toBe(PROVIDER_OFFERS.filter((o) => o.provider === "kie").length);
  });
});

describe("routeAndCreateTask fallback & 1.3x cost ceiling", () => {
  const sampleReq = {
    model: "happywan",
    prompt: "sunset waves on beach",
    aspect: "9:16",
    params: { duration: 6, quality: "720p", sound: true },
    refs: {},
  };

  function makeMockAdapter(
    id: "kie" | "fal" | "reapi",
    createImpl: ProviderAdapter["createTask"],
    balanceUsd?: number,
  ): ProviderAdapter {
    return {
      id,
      isConfigured: () => true,
      supportsModel: () => true,
      createTask: createImpl,
      getTask: vi.fn(async () => ({ state: "pending" as const })),
      ...(balanceUsd !== undefined
        ? {
            getBalance: vi.fn(async () => ({
              available: true,
              balanceUsd,
              rawCredits: Math.round(balanceUsd * 1000),
              checkedAt: "2026-12-27T20:00:00.000Z",
            })),
          }
        : {}),
    };
  }

  it("falls back from cheapest provider on 5xx / 429 when next provider is within 1.3x cap", async () => {
    // happywan 720p: reapi $0.085, kie $0.10 (ratio 1.176 <= 1.3), fal $0.12 (ratio 1.412 > 1.3)
    const reapiCreate = vi.fn(async () => ({
      ok: false as const,
      provider: "reapi" as const,
      error: "busy" as const,
      httpStatus: 429,
      message: "429 rate limited",
      retryable: true,
    }));
    const kieCreate = vi.fn(async () => ({
      ok: true as const,
      provider: "kie" as const,
      taskId: "kie-task-99",
      storedTaskId: "kie-task-99",
    }));
    const falCreate = vi.fn(async () => ({
      ok: true as const,
      provider: "fal" as const,
      taskId: "fal-req-1",
      storedTaskId: "fal:fal-ai/happywan:fal-req-1",
    }));

    const res = await routeAndCreateTask(sampleReq, {
      activeProviders: ["kie", "fal", "reapi"],
      adapters: {
        reapi: makeMockAdapter("reapi", reapiCreate),
        kie: makeMockAdapter("kie", kieCreate),
        fal: makeMockAdapter("fal", falCreate),
      },
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.provider).toBe("kie");
    expect(res.taskId).toBe("kie-task-99");
    expect(reapiCreate).toHaveBeenCalledTimes(1);
    expect(kieCreate).toHaveBeenCalledTimes(1);
    expect(falCreate).not.toHaveBeenCalled();
    expect(res.attempts).toHaveLength(2);
    expect(res.attempts[0]).toMatchObject({ provider: "reapi", ok: false, httpStatus: 429 });
    expect(res.attempts[1]).toMatchObject({ provider: "kie", ok: true });
  });

  it("refuses fallback when next provider exceeds MAX_FALLBACK_COST_RATIO (1.3x)", async () => {
    // muse-video-2 720p: reapi $0.01, kie $0.03 (ratio 3.0x > 1.3x!), fal $0.04 (ratio 4.0x > 1.3x!)
    const decision = buildRoutingDecision("muse-video-2", { variant: "720p" }, ["kie", "fal", "reapi"], 100);
    expect(decision).not.toBeNull();
    expect(decision!.bestOffer.provider).toBe("reapi");
    expect(decision!.fallbackCandidates).toHaveLength(0);
    expect(decision!.blockedFallbacks.map((b) => b.offer.provider)).toEqual(["kie", "fal"]);
    expect(MAX_FALLBACK_COST_RATIO).toBe(1.3);

    const reapiCreate = vi.fn(async () => ({
      ok: false as const,
      provider: "reapi" as const,
      error: "provider" as const,
      httpStatus: 502,
      message: "502 bad gateway",
      retryable: true,
    }));
    const kieCreate = vi.fn(async () => ({
      ok: true as const,
      provider: "kie" as const,
      taskId: "should-not-run",
      storedTaskId: "should-not-run",
    }));

    const res = await routeAndCreateTask(
      { ...sampleReq, model: "muse-video-2" },
      {
        activeProviders: ["kie", "fal", "reapi"],
        adapters: {
          reapi: makeMockAdapter("reapi", reapiCreate),
          kie: makeMockAdapter("kie", kieCreate),
          fal: makeMockAdapter("fal", kieCreate),
        },
      },
    );

    expect(res.ok).toBe(false);
    expect(reapiCreate).toHaveBeenCalledTimes(1);
    expect(kieCreate).not.toHaveBeenCalled();
    expect(res.attempts.some((a) => a.skippedReason === "fallback_cap_exceeded")).toBe(true);
  });

  it("skips provider with zero balance and falls back to next eligible provider", async () => {
    const customOffers: ProviderOffer[] = [
      { provider: "reapi", modelId: "happywan", providerModelId: "happywan", variant: "720p", unit: "second", costUsd: 0.085, priority: 50 },
      { provider: "kie", modelId: "happywan", providerModelId: "happywan/video", variant: "720p", unit: "second", costUsd: 0.10, priority: 20 },
    ];
    const reapiCreate = vi.fn();
    const kieCreate = vi.fn(async () => ({
      ok: true as const,
      provider: "kie" as const,
      taskId: "kie-ok-1",
      storedTaskId: "kie-ok-1",
    }));

    const res = await routeAndCreateTask(sampleReq, {
      activeProviders: ["reapi", "kie"],
      offers: customOffers,
      checkBalanceBeforeSubmit: true,
      adapters: {
        reapi: makeMockAdapter("reapi", reapiCreate, 0),
        kie: makeMockAdapter("kie", kieCreate),
      },
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.provider).toBe("kie");
    expect(reapiCreate).not.toHaveBeenCalled();
    expect(res.attempts[0]).toMatchObject({ provider: "reapi", skippedReason: "zero_balance" });
  });
});

describe("Backward compatibility with KIE_API_KEY only", () => {
  it("activates only kie when only KIE_API_KEY is set and respects DISABLED flags", () => {
    expect(getActiveProviders({ KIE_API_KEY: "test-kie" })).toEqual(["kie"]);
    expect(isAnyGenerationProviderConfigured({ KIE_API_KEY: "test-kie" })).toBe(true);
    expect(isAnyGenerationProviderConfigured({})).toBe(false);

    expect(
      getActiveProviders({
        KIE_API_KEY: "k",
        FAL_KEY: "f",
        REAPI_API_KEY: "r",
        PROVIDER_REAPI_DISABLED: "true",
      }),
    ).toEqual(["kie", "fal"]);

    expect(
      getActiveProviders({
        KIE_API_KEY: "k",
        FAL_KEY: "f",
        DISABLED_PROVIDERS: "fal",
      }),
    ).toEqual(["kie"]);
  });

  it("routes legacy unprefixed task_id to kie and prefixed task_id to its provider", () => {
    expect(resolveProviderForTask("legacy-task-123", {})).toEqual({
      provider: "kie",
      rawTaskId: "legacy-task-123",
    });
    expect(resolveProviderForTask("reapi:task_abc", {})).toEqual({
      provider: "reapi",
      rawTaskId: "task_abc",
    });
    expect(resolveProviderForTask("fal:fal-ai/happywan:req-77", {})).toEqual({
      provider: "fal",
      rawTaskId: "fal:fal-ai/happywan:req-77",
    });
    expect(
      resolveProviderForTask("raw-id-55", { _provider: "reapi", _provider_task_id: "task_55" }),
    ).toEqual({
      provider: "reapi",
      rawTaskId: "task_55",
    });
  });

  it("stores _provider and _provider_task_id in DB params without affecting fingerprint or regeneration", async () => {
    const model = contentModel("nano-banana-2");
    const inserted: Record<string, unknown>[] = [];
    const res = await runLiveContentGeneration(
      { userId: "u1", model, prompt: "cat", aspect: "4:5", params: { size: "1K" }, want: 1 },
      {
        debit: async () => ({ ok: true, balance: 92 }),
        refund: async () => ({ ok: true, balance: 100 }),
        createTask: async () => ({
          ok: true,
          taskId: "reapi:task_1",
          provider: "reapi",
          providerTaskId: "task_1",
        }),
        insertRow: async (row) => {
          inserted.push(row.params);
          return {
            data: {
              id: "gen-1",
              kind: row.kind,
              model: row.model,
              prompt: row.prompt,
              params: row.params,
              status: row.status,
              file_path: null,
              aspect: row.aspect,
              hidden: false,
              created_at: "2026-12-27T20:00:00.000Z",
              task_id: row.task_id,
            },
            error: null,
          };
        },
        poll: vi.fn(),
      },
    );

    expect(res.ok).toBe(true);
    expect(inserted[0]).toMatchObject({
      _provider: "reapi",
      _provider_task_id: "task_1",
      _credits_charged: 8,
    });

    // _provider и _provider_task_id игнорируются в generationFingerprint и regenerationInput
    const fpClean = generationFingerprint({ model: "nano-banana-2", prompt: "cat", aspect: "4:5", params: { size: "1K" } });
    const fpWithMeta = generationFingerprint({ model: "nano-banana-2", prompt: "cat", aspect: "4:5", params: inserted[0]! });
    expect(fpWithMeta).toBe(fpClean);

    const regen = regenerationInput({ model: "nano-banana-2", prompt: "cat", aspect: "4:5", params: inserted[0]! });
    expect(regen?.params).toEqual({ size: "1K" });
  });
});

describe("fal.ai & reAPI adapter HTTP contracts", () => {
  it("falAdapter submits to queue.fal.run with Authorization: Key and polls status -> result", async () => {
    const prevKey = process.env["FAL_KEY"];
    process.env["FAL_KEY"] = "fal-secret-key";
    try {
      expect(extractFalBaseAppPath("fal-ai/bytedance/seedance/v2/mini/text-to-video")).toBe("fal-ai/bytedance");
      expect(
        extractFalBaseAppPath("https://queue.fal.run/fal-ai/bytedance/requests/req-123/status"),
      ).toBe("fal-ai/bytedance");
      expect(parseFalStoredTaskId(formatFalStoredTaskId("fal-ai/happywan", "req-1"))).toEqual({
        baseAppPath: "fal-ai/happywan",
        requestId: "req-1",
      });

      const calls: { url: string; auth: string | null }[] = [];
      const mockFetch = vi.fn(async (url: string, init?: RequestInit) => {
        const headers = (init?.headers ?? {}) as Record<string, string>;
        calls.push({ url, auth: headers["Authorization"] ?? null });
        if (init?.method === "POST") {
          return jsonResponse({
            request_id: "req-abc",
            status_url: "https://queue.fal.run/fal-ai/happywan/requests/req-abc/status",
            response_url: "https://queue.fal.run/fal-ai/happywan/requests/req-abc",
          });
        }
        if (url.endsWith("/status")) {
          return jsonResponse({
            status: "COMPLETED",
            response_url: "https://queue.fal.run/fal-ai/happywan/requests/req-abc",
          });
        }
        return jsonResponse({ video: { url: "https://v3.fal.media/files/out.mp4" } });
      });

      const offer = PROVIDER_OFFERS.find((o) => o.provider === "fal" && o.modelId === "happywan" && o.variant === "720p")!;
      const created = await falAdapter.createTask(
        { model: "happywan", prompt: "ocean", aspect: "9:16", params: { duration: 6, quality: "720p" }, refs: {} },
        offer,
        mockFetch,
      );
      expect(created).toMatchObject({
        ok: true,
        provider: "fal",
        taskId: "req-abc",
        storedTaskId: "fal:fal-ai/happywan:req-abc",
      });

      const polled = await getRoutedTask(
        "fal:fal-ai/happywan:req-abc",
        { _provider: "fal", _provider_task_id: "req-abc" },
        { fetchImpl: mockFetch },
      );
      expect(polled).toEqual({ state: "success", urls: ["https://v3.fal.media/files/out.mp4"] });
      expect(calls[0]?.auth).toBe("Key fal-secret-key");
      expect(calls[1]?.url).toBe("https://queue.fal.run/fal-ai/happywan/requests/req-abc/status");
    } finally {
      if (prevKey === undefined) delete process.env["FAL_KEY"];
      else process.env["FAL_KEY"] = prevKey;
    }
  });

  it("reapiAdapter submits, polls /v1/tasks/{id} and checks /api/v1/balance", async () => {
    const prevKey = process.env["REAPI_API_KEY"];
    process.env["REAPI_API_KEY"] = "reapi-secret-key";
    try {
      const mockFetch = vi.fn(async (url: string, init?: RequestInit) => {
        const headers = (init?.headers ?? {}) as Record<string, string>;
        expect(headers["Authorization"]).toBe("Bearer reapi-secret-key");

        if (url.endsWith("/v1/images/generations")) {
          return jsonResponse({ id: "task_01abc" });
        }
        if (url.endsWith("/v1/tasks/task_01abc")) {
          return jsonResponse({
            id: "task_01abc",
            status: "completed",
            output: { image_urls: ["https://cdn.reapi.ai/media/tasks/01abc/0.png"] },
          });
        }
        if (url.endsWith("/api/v1/balance")) {
          return jsonResponse({ balance: 12500 });
        }
        return jsonResponse({}, 404);
      });

      const offer = PROVIDER_OFFERS.find((o) => o.provider === "reapi" && o.modelId === "gpt-image-2" && o.variant === "1K")!;
      const created = await reapiAdapter.createTask(
        { model: "gpt-image-2", prompt: "neon city", aspect: "4:5", params: { size: "1K" }, refs: {} },
        offer,
        mockFetch,
      );
      expect(created).toEqual({
        ok: true,
        provider: "reapi",
        taskId: "task_01abc",
        storedTaskId: "reapi:task_01abc",
      });

      const polled = await getRoutedTask(
        "reapi:task_01abc",
        { _provider: "reapi", _provider_task_id: "task_01abc" },
        { fetchImpl: mockFetch },
      );
      expect(polled).toEqual({
        state: "success",
        urls: ["https://cdn.reapi.ai/media/tasks/01abc/0.png"],
      });

      const bal = await reapiAdapter.getBalance!(mockFetch);
      expect(bal).toMatchObject({ available: true, rawCredits: 12500, balanceUsd: 12.5 });
    } finally {
      if (prevKey === undefined) delete process.env["REAPI_API_KEY"];
      else process.env["REAPI_API_KEY"] = prevKey;
    }
  });
});


describe("PoYo, APIMart and Runware adapters", () => {
  function withEnv<T>(name: string, value: string, fn: () => Promise<T>): Promise<T> {
    const prev = process.env[name];
    process.env[name] = value;
    return fn().finally(() => {
      if (prev === undefined) delete process.env[name];
      else process.env[name] = prev;
    });
  }

  it("registers poyo, apimart and runware in the router only when their keys are set", () => {
    expect(getActiveProviders({ KIE_API_KEY: "k" })).toEqual(["kie"]);
    expect(
      getActiveProviders({ KIE_API_KEY: "k", POYO_API_KEY: "p", APIMART_API_KEY: "a", RUNWARE_API_KEY: "r" }),
    ).toEqual(["kie", "poyo", "apimart", "runware"]);
    expect(
      getActiveProviders({
        KIE_API_KEY: "k",
        POYO_API_KEY: "p",
        APIMART_API_KEY: "a",
        RUNWARE_API_KEY: "r",
        DISABLED_PROVIDERS: "poyo",
        PROVIDER_RUNWARE_DISABLED: "1",
      }),
    ).toEqual(["kie", "apimart"]);
  });

  it("poyoAdapter submits to /api/generate/submit, polls status and reads /api/user/balance", async () => {
    await withEnv("POYO_API_KEY", "poyo-test", async () => {
      const calls: { url: string; method: string; body: unknown }[] = [];
      const mockFetch = vi.fn(async (url: string, init?: RequestInit) => {
        const headers = (init?.headers ?? {}) as Record<string, string>;
        expect(headers["Authorization"]).toBe("Bearer poyo-test");
        calls.push({ url, method: init?.method ?? "GET", body: init?.body ? JSON.parse(String(init.body)) : null });
        if (url.endsWith("/api/generate/submit")) {
          return jsonResponse({ code: 200, data: { task_id: "task-unified-1", status: "not_started" } });
        }
        if (url.endsWith("/api/generate/status/task-unified-1")) {
          return jsonResponse({
            code: 200,
            data: { task_id: "task-unified-1", status: "finished", files: [{ file_url: "https://storage.poyo.ai/v.mp4", file_type: "video" }] },
          });
        }
        if (url.endsWith("/api/user/balance")) {
          return jsonResponse({ code: 200, data: { credits_amount: 17276 } });
        }
        return jsonResponse({ code: 404 }, 404);
      });

      const offer = PROVIDER_OFFERS.find((o) => o.provider === "poyo" && o.modelId === "happywan" && o.variant === "720p")!;
      const created = await poyoAdapter.createTask(
        { model: "happywan", prompt: "fox", aspect: "9:16", params: { duration: 5, quality: "720p", sound: true }, refs: {} },
        offer,
        mockFetch,
      );
      expect(created).toEqual({ ok: true, provider: "poyo", taskId: "task-unified-1", storedTaskId: "poyo:task-unified-1" });
      expect(calls[0]?.body).toMatchObject({ model: "happywan", input: { resolution: "720p", aspect_ratio: "9:16", duration: 5 } });

      const polled = await getRoutedTask("poyo:task-unified-1", { _provider: "poyo" }, { fetchImpl: mockFetch });
      expect(polled).toEqual({ state: "success", urls: ["https://storage.poyo.ai/v.mp4"] });

      const bal = await poyoAdapter.getBalance!(mockFetch);
      expect(bal).toMatchObject({ available: true, rawCredits: 17276 });
    });
  });

  it("poyoAdapter maps 401/402/429 to auth/no_credits/busy and marks them retryable", async () => {
    await withEnv("POYO_API_KEY", "poyo-test", async () => {
      const offer = PROVIDER_OFFERS.find((o) => o.provider === "poyo" && o.modelId === "happywan" && o.variant === "720p")!;
      const req = { model: "happywan", prompt: "fox", aspect: "9:16", params: {}, refs: {} };
      for (const [status, error] of [[401, "auth"], [402, "no_credits"], [429, "busy"]] as const) {
        const res = await poyoAdapter.createTask(req, offer, async () =>
          jsonResponse({ code: status, error: { message: "x" } }, status),
        );
        expect(res).toMatchObject({ ok: false, provider: "poyo", error, retryable: true });
      }
    });
  });

  it("apimartAdapter submits video, reads data[0].task_id, polls /v1/tasks and reads /v1/user/balance", async () => {
    await withEnv("APIMART_API_KEY", "apimart-test", async () => {
      const calls: { url: string; body: unknown }[] = [];
      const mockFetch = vi.fn(async (url: string, init?: RequestInit) => {
        const headers = (init?.headers ?? {}) as Record<string, string>;
        expect(headers["Authorization"]).toBe("Bearer apimart-test");
        calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : null });
        if (url.endsWith("/v1/videos/generations")) {
          return jsonResponse({ code: 200, data: [{ status: "submitted", task_id: "task_am_1" }] });
        }
        if (url.includes("/v1/tasks/task_am_1")) {
          return jsonResponse({
            code: 200,
            data: { id: "task_am_1", status: "completed", result: { videos: [{ url: ["https://upload.apimart.ai/v.mp4"] }] } },
          });
        }
        if (url.endsWith("/v1/user/balance")) {
          return jsonResponse({ success: true, remain_balance: 12.5, used_balance: 1 });
        }
        return jsonResponse({}, 404);
      });

      const offer = PROVIDER_OFFERS.find((o) => o.provider === "apimart" && o.modelId === "happywan" && o.variant === "720p")!;
      const created = await apimartAdapter.createTask(
        { model: "happywan", prompt: "kitten", aspect: "16:9", params: { duration: 5, quality: "720p" }, refs: {} },
        offer,
        mockFetch,
      );
      expect(created).toEqual({ ok: true, provider: "apimart", taskId: "task_am_1", storedTaskId: "apimart:task_am_1" });
      expect(calls[0]?.url).toBe("https://api.apimart.ai/v1/videos/generations");
      expect(calls[0]?.body).toMatchObject({ model: "happywan", resolution: "720P", aspect_ratio: "16:9", duration: 5 });

      const polled = await getRoutedTask("task_am_1", { _provider: "apimart", _provider_task_id: "task_am_1" }, { fetchImpl: mockFetch });
      expect(polled).toEqual({ state: "success", urls: ["https://upload.apimart.ai/v.mp4"] });

      const bal = await apimartAdapter.getBalance!(mockFetch);
      expect(bal).toMatchObject({ available: true, balanceUsd: 12.5 });
    });
  });

  it("runwareAdapter posts async task array with Bearer auth, polls getResponse and reads account balance", async () => {
    await withEnv("RUNWARE_API_KEY", "runware-test", async () => {
      const bodies: Record<string, unknown>[][] = [];
      const mockFetch = vi.fn(async (url: string, init?: RequestInit) => {
        expect(url).toBe("https://api.runware.ai/v1");
        const headers = (init?.headers ?? {}) as Record<string, string>;
        expect(headers["Authorization"]).toBe("Bearer runware-test");
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>[];
        bodies.push(body);
        const task = body[0]!;
        if (task["taskType"] === "imageInference") {
          return jsonResponse({ data: [{ taskType: "imageInference", taskUUID: task["taskUUID"] }] });
        }
        if (task["taskType"] === "getResponse") {
          return jsonResponse({ data: [{ taskType: "imageInference", taskUUID: task["taskUUID"], status: "success", imageURL: "https://im.runware.ai/i.jpg" }] });
        }
        if (task["taskType"] === "accountManagement") {
          return jsonResponse({ data: [{ taskType: "accountManagement", operation: "getDetails", balance: 0 }] });
        }
        return jsonResponse({}, 400);
      });

      const offer = PROVIDER_OFFERS.find((o) => o.provider === "runware" && o.modelId === "nano-banana-2" && o.variant === "1K")!;
      const created = await runwareAdapter.createTask(
        { model: "nano-banana-2", prompt: "cat", aspect: "4:5", params: { size: "1K" }, refs: {} },
        offer,
        mockFetch,
      );
      expect(created.ok).toBe(true);
      if (!created.ok) return;
      expect(created.storedTaskId).toBe(`runware:${created.taskId}`);
      expect(bodies[0]?.[0]).toMatchObject({ taskType: "imageInference", deliveryMethod: "async", model: offer.providerModelId });

      const polled = await getRoutedTask(created.storedTaskId, {}, { fetchImpl: mockFetch });
      expect(polled).toEqual({ state: "success", urls: ["https://im.runware.ai/i.jpg"] });

      const bal = await runwareAdapter.getBalance!(mockFetch);
      expect(bal).toMatchObject({ available: true, balanceUsd: 0 });
    });
  });

  it("falls back from poyo to kie within the 1.3x cap using default adapters registry", async () => {
    const prev = { poyo: process.env["POYO_API_KEY"], kie: process.env["KIE_API_KEY"] };
    process.env["POYO_API_KEY"] = "p";
    process.env["KIE_API_KEY"] = "k";
    try {
      expect(DEFAULT_ADAPTERS.poyo).toBe(poyoAdapter);
      expect(DEFAULT_ADAPTERS.apimart).toBe(apimartAdapter);
      expect(DEFAULT_ADAPTERS.runware).toBe(runwareAdapter);
    } finally {
      if (prev.poyo === undefined) delete process.env["POYO_API_KEY"];
      else process.env["POYO_API_KEY"] = prev.poyo;
      if (prev.kie === undefined) delete process.env["KIE_API_KEY"];
      else process.env["KIE_API_KEY"] = prev.kie;
    }

    // happywan 720p: poyo $0.08, kie $0.10 (1.25x <= 1.3)
    const poyoCreate = vi.fn(async () => ({
      ok: false as const,
      provider: "poyo" as const,
      error: "no_credits" as const,
      httpStatus: 402,
      message: "402",
      retryable: true,
    }));
    const kieCreate = vi.fn(async () => ({ ok: true as const, provider: "kie" as const, taskId: "kie-2", storedTaskId: "kie-2" }));
    const stub = (id: "poyo" | "kie", createTask: ProviderAdapter["createTask"]): ProviderAdapter => ({
      id,
      isConfigured: () => true,
      supportsModel: () => true,
      createTask,
      getTask: async () => ({ state: "pending" }),
    });
    const res = await routeAndCreateTask(
      { model: "happywan", prompt: "x", aspect: "9:16", params: { duration: 6, quality: "720p" }, refs: {} },
      { activeProviders: ["poyo", "kie"], adapters: { poyo: stub("poyo", poyoCreate), kie: stub("kie", kieCreate) } },
    );
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.provider).toBe("kie");
  });
});
