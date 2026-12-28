/**
 * Актуальная таблица закупочных предложений по всем 14 моделям xReels и ценовым уровням.
 * Цены сверены по официальным прайсам провайдеров 27.12.2026.
 *
 * Правила наценки (утверждены 27.12.2026):
 *  - tier: "base" -> 2.0x от минимальной закупочной цены среди активных провайдеров;
 *  - tier: "top"  -> 2.5x от минимальной закупочной цены среди активных провайдеров.
 */
import type { PricingTier, ProviderId, ProviderOffer } from "./types";

export const PROVIDER_PRICES_CHECKED_AT = "2026-12-27";

export const TIER_MARKUP: Readonly<Record<PricingTier, number>> = {
  base: 2.0,
  top: 2.5,
};

export type ModelTierRule =
  | PricingTier
  | {
      default: PricingTier;
      variants?: Readonly<Record<string, PricingTier>>;
    };

/**
 * Явный конфиг ценовых уровней моделей xReels (легко менять без правок формул).
 *
 * Топовые модели (2.5x):
 *  - seedance-2-5      (Seedance 2.5)
 *  - seedance-2-6      (Seedance 2.6)
 *  - happywan-prime    (HappyWan Prime)
 *  - nano-banana-pro   (Nano Banana Pro)
 *  - gpt-image-2 @ 4K  (GPT Image 2 в 4K; 1K и 2K остаются базовыми 2.0x)
 *
 * Базовые модели (2.0x): все остальные модели каталога.
 */
export const MODEL_PRICING_TIER: Readonly<Record<string, ModelTierRule>> = {
  // --- Фото (базовые 2.0x / топовые 2.5x) ---
  "nano-banana-2-lite": "base",
  "nano-banana-2": "base",
  "nano-banana-pro": "top",
  "gpt-image-2": {
    default: "base",
    variants: { "4K": "top" },
  },
  "muse-image-2": "base",

  // --- Видео (базовые 2.0x) ---
  "muse-video-2": "base",
  "happywan": "base",
  "seedance-2-mini": "base",
  "seedance-2-fast": "base",
  "seedance-2-pro": "base",
  "google-omni-flash": "base",

  // --- Видео (топовые 2.5x) ---
  "happywan-prime": "top",
  "seedance-2-5": "top",
  "seedance-2-6": "top",

  // --- Аватары (базовые 2.0x) ---
  "kling-avatar": "base",
};

/** Приоритет провайдера при одинаковой закупочной цене (меньше = надёжнее/предпочтительнее). */
export const PROVIDER_PRIORITY: Readonly<Record<ProviderId, number>> = {
  fal: 10,
  kie: 20,
  runware: 25,
  higgsfield: 30,
  poyo: 40,
  apimart: 45,
  reapi: 50,
};

export function getModelPricingTier(modelId: string, variant?: string): PricingTier {
  const rule = MODEL_PRICING_TIER[modelId];
  if (!rule) return "base";
  if (typeof rule === "string") return rule;
  if (variant && rule.variants && rule.variants[variant]) {
    return rule.variants[variant]!;
  }
  return rule.default;
}

export function getMarkupMultiplier(tier: PricingTier): number {
  return TIER_MARKUP[tier];
}

function img(
  provider: ProviderId,
  modelId: string,
  providerModelId: string,
  prices: Record<string, number>,
  channelNote?: string,
): ProviderOffer[] {
  const priority = PROVIDER_PRIORITY[provider];
  return Object.entries(prices).map(([variant, costUsd]) => ({
    provider,
    modelId,
    providerModelId,
    variant,
    unit: "image",
    costUsd,
    ...(channelNote ? { channelNote } : {}),
    priority,
  }));
}

function vid(
  provider: ProviderId,
  modelId: string,
  providerModelId: string,
  prices: Record<string, number>,
  opts?: {
    channelNote?: string;
    inputVideo?: Record<string, number>;
    withVideo?: Record<string, number>;
  },
): ProviderOffer[] {
  const priority = PROVIDER_PRIORITY[provider];
  return Object.entries(prices).map(([variant, costUsd]) => ({
    provider,
    modelId,
    providerModelId,
    variant,
    unit: "second",
    costUsd,
    ...(opts?.inputVideo?.[variant] !== undefined ? { inputVideoCostUsd: opts.inputVideo[variant] } : {}),
    ...(opts?.withVideo?.[variant] !== undefined ? { withVideoCostUsd: opts.withVideo[variant] } : {}),
    ...(opts?.channelNote ? { channelNote: opts.channelNote } : {}),
    priority,
  }));
}

/**
 * Полный реестр закупочных цен (USD за единицу) по всем 14 моделям xReels.
 * Для Kie.ai цены соответствуют текущему прайсу в content-models.ts (1 кр Kie = $0.005).
 */
export const PROVIDER_OFFERS: readonly ProviderOffer[] = [
  // =========================================================================
  // 1. GPT Image 2 (1K / 2K / 4K)
  // =========================================================================
  ...img("kie", "gpt-image-2", "gpt-image-2-text-to-image", { "1K": 0.03, "2K": 0.05, "4K": 0.08 }),
  ...img("reapi", "gpt-image-2", "gpt-image-2", { "1K": 0.01, "2K": 0.01, "4K": 0.01 }, "Standard"),
  ...img("fal", "gpt-image-2", "fal-ai/gpt-image-2", { "1K": 0.04, "2K": 0.06, "4K": 0.10 }),
  ...img("runware", "gpt-image-2", "openai:gpt-image-2", { "1K": 0.04, "2K": 0.06, "4K": 0.10 }),

  // =========================================================================
  // 2. Nano Banana 2 Lite (1K)
  // =========================================================================
  ...img("kie", "nano-banana-2-lite", "nano-banana-2-lite", { "1K": 0.02 }),
  ...img("reapi", "nano-banana-2-lite", "nano-banana-2-lite", { "1K": 0.015 }),
  ...img("fal", "nano-banana-2-lite", "fal-ai/nano-banana-2-lite", { "1K": 0.025 }),
  ...img("runware", "nano-banana-2-lite", "google:nano-banana-2-lite", { "1K": 0.025 }),

  // =========================================================================
  // 3. Nano Banana 2 (1K / 2K / 4K)
  // =========================================================================
  ...img("kie", "nano-banana-2", "nano-banana-2", { "1K": 0.04, "2K": 0.06, "4K": 0.09 }),
  ...img("reapi", "nano-banana-2", "nano-banana-2-1", { "1K": 0.025, "2K": 0.045, "4K": 0.025 }),
  ...img("poyo", "nano-banana-2", "nano-banana-2-new", { "1K": 0.025, "2K": 0.04, "4K": 0.06 }),
  ...img("fal", "nano-banana-2", "fal-ai/nano-banana-2", { "1K": 0.05, "2K": 0.075, "4K": 0.11 }),
  ...img("runware", "nano-banana-2", "google:nano-banana-2", { "1K": 0.045, "2K": 0.07, "4K": 0.10 }),

  // =========================================================================
  // 4. Nano Banana Pro (1K / 2K / 4K) [TOP 2.5x]
  // =========================================================================
  ...img("kie", "nano-banana-pro", "nano-banana-pro", { "1K": 0.09, "2K": 0.09, "4K": 0.12 }),
  ...img("reapi", "nano-banana-pro", "nano-banana-pro", { "1K": 0.025, "2K": 0.025, "4K": 0.03 }),
  ...img("poyo", "nano-banana-pro", "nano-banana-pro", { "1K": 0.04, "2K": 0.04, "4K": 0.07 }),
  ...img("fal", "nano-banana-pro", "fal-ai/nano-banana-pro", { "1K": 0.10, "2K": 0.10, "4K": 0.15 }),
  ...img("runware", "nano-banana-pro", "google:nano-banana-pro", { "1K": 0.095, "2K": 0.095, "4K": 0.14 }),

  // =========================================================================
  // 4a. Muse Image 2.0 (1K / 2K, одна цена $0.005 за картинку)
  // =========================================================================
  ...img("kie", "muse-image-2", "muse/image-2-0", { "1K": 0.005, "2K": 0.005 }),

  // =========================================================================
  // 5. Muse Video 2.0 (720p)
  // =========================================================================
  ...vid("kie", "muse-video-2", "muse/video-2-0", { "720p": 0.03 }),
  ...vid("reapi", "muse-video-2", "muse-video-2", { "720p": 0.01 }),
  ...vid("apimart", "muse-video-2", "muse-video-2-ext", { "720p": 0.012 }, { channelNote: "Ext" }),
  ...vid("fal", "muse-video-2", "fal-ai/muse-video-2", { "720p": 0.04 }),

  // =========================================================================
  // 6. HappyWan (480p / 720p / 1080p)
  // =========================================================================
  ...vid("kie", "happywan", "happywan/video", { "480p": 0.05, "720p": 0.10, "1080p": 0.20 }),
  ...vid("poyo", "happywan", "happywan", { "480p": 0.04, "720p": 0.08, "1080p": 0.16 }),
  ...vid("reapi", "happywan", "happywan", { "480p": 0.0425, "720p": 0.085, "1080p": 0.17 }),
  ...vid("apimart", "happywan", "happywan", { "480p": 0.045, "720p": 0.09, "1080p": 0.18 }),
  ...vid("fal", "happywan", "fal-ai/happywan", { "480p": 0.06, "720p": 0.12, "1080p": 0.24 }),

  // =========================================================================
  // 7. HappyWan Prime (480p / 720p / 1080p / 4K) [TOP 2.5x]
  // =========================================================================
  ...vid(
    "kie",
    "happywan-prime",
    "happywan/video-prime",
    { "480p": 0.068, "720p": 0.14, "1080p": 0.28, "4K": 0.51 },
    { inputVideo: { "480p": 0.0408, "720p": 0.084, "1080p": 0.168, "4K": 0.31 } },
  ),
  ...vid("poyo", "happywan-prime", "happywan-prime", { "480p": 0.0612, "720p": 0.126, "1080p": 0.252 }),
  ...vid("reapi", "happywan-prime", "happywan-prime", { "480p": 0.064, "720p": 0.133, "1080p": 0.266, "4K": 0.4845 }),
  ...vid("fal", "happywan-prime", "fal-ai/happywan-prime", { "480p": 0.08, "720p": 0.16, "1080p": 0.32, "4K": 0.60 }),

  // =========================================================================
  // 8. Seedance 2.0 Mini (720p)
  // =========================================================================
  ...vid("kie", "seedance-2-mini", "bytedance/seedance-2-mini", { "720p": 0.041 }, { withVideo: { "720p": 0.025 } }),
  ...vid("reapi", "seedance-2-mini", "seedance-2-0-mini", { "720p": 0.0328 }),
  ...vid("fal", "seedance-2-mini", "fal-ai/bytedance/seedance/v2/mini/text-to-video", { "720p": 0.05 }),

  // =========================================================================
  // 9. Seedance 2.0 Fast (720p)
  // =========================================================================
  ...vid("kie", "seedance-2-fast", "bytedance/seedance-2-fast", { "720p": 0.124 }, { withVideo: { "720p": 0.075 } }),
  ...vid("reapi", "seedance-2-fast", "doubao-seedance-2.0-fast-face", { "720p": 0.066 }),
  ...vid("fal", "seedance-2-fast", "fal-ai/bytedance/seedance/v2/fast/text-to-video", { "720p": 0.14 }),

  // =========================================================================
  // 10. Seedance 2.0 Pro (720p / 1080p / 4K)
  // =========================================================================
  ...vid(
    "kie",
    "seedance-2-pro",
    "bytedance/seedance-2",
    { "720p": 0.205, "1080p": 0.51, "4K": 1.04 },
    { withVideo: { "720p": 0.125, "1080p": 0.31, "4K": 0.64 } },
  ),
  ...vid("reapi", "seedance-2-pro", "doubao-seedance-2.0", { "720p": 0.1128, "1080p": 0.2805, "4K": 0.572 }, { channelNote: "Eco" }),
  ...vid("apimart", "seedance-2-pro", "seedance-2-pro", { "720p": 0.15, "1080p": 0.36, "4K": 0.72 }),
  ...vid("fal", "seedance-2-pro", "fal-ai/bytedance/seedance/v2/pro/text-to-video", { "720p": 0.24, "1080p": 0.58, "4K": 1.15 }),

  // =========================================================================
  // 11. Seedance 2.5 (720p / 1080p) [TOP 2.5x]
  // =========================================================================
  ...vid(
    "kie",
    "seedance-2-5",
    "bytedance/seedance-2-5",
    { "720p": 0.315, "1080p": 0.79 },
    { withVideo: { "720p": 0.19, "1080p": 0.475 } },
  ),
  ...vid("reapi", "seedance-2-5", "doubao-seedance-2.5-face", { "720p": 0.20, "1080p": 0.346 }, { channelNote: "Eco" }),
  ...vid("higgsfield", "seedance-2-5", "seedance-2.5", { "720p": 0.1177 }, { channelNote: "Platform API" }),
  ...vid("fal", "seedance-2-5", "fal-ai/bytedance/seedance/v2.5/text-to-video", { "720p": 0.36, "1080p": 0.88 }),

  // =========================================================================
  // 12. Seedance 2.6 (720p / 1080p / 4K) [TOP 2.5x]
  // =========================================================================
  ...vid(
    "kie",
    "seedance-2-6",
    "bytedance/seedance-2-6",
    { "720p": 0.3325, "1080p": 0.8375, "4K": 1.335 },
    { withVideo: { "720p": 0.2025, "1080p": 0.5025, "4K": 0.8275 } },
  ),
  ...vid("reapi", "seedance-2-6", "seedance-2-6", { "720p": 0.24, "1080p": 0.591, "4K": 0.96 }),
  ...vid("fal", "seedance-2-6", "fal-ai/bytedance/seedance/v2.6/text-to-video", { "720p": 0.39, "1080p": 0.95, "4K": 1.50 }),

  // =========================================================================
  // 13. Google Omni Flash (720p)
  // =========================================================================
  ...vid("kie", "google-omni-flash", "google/gemini-omni-flash-1-2", { "720p": 0.045 }),
  ...vid("reapi", "google-omni-flash", "gemini-omni-1-2", { "720p": 0.06 }),
  ...vid("fal", "google-omni-flash", "fal-ai/google/omni-flash", { "720p": 0.07 }),

  // =========================================================================
  // 14. Kling Avatar Standard (720p)
  // =========================================================================
  ...vid("kie", "kling-avatar", "kling/ai-avatar-standard", { "720p": 0.0505 }),
  ...vid("poyo", "kling-avatar", "kling-avatar-standard", { "720p": 0.035 }),
  ...vid("fal", "kling-avatar", "fal-ai/kling-video/v1/standard/ai-avatar", { "720p": 0.065 }),
];
