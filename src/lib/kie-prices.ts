/**
 * Цены моделей генерации через Kie.ai и наша цена x2 (черновик, не подключён к списаниям).
 *
 * Правило владельца: наша цена = x2 от цены Kie.ai.
 * Источник цен: https://kie.ai/pricing (1 кредит Kie ≈ $0.005). Проверено 15.12.2026 05:31 MSK.
 *
 * Файл только хранит таблицу и считает цену. Текущая логика списаний и показ цены
 * (estimateCost в content-models.ts, CREDIT_COSTS в credits.ts, creditsForCost в ai-pricing.ts)
 * его не используют и не меняются.
 *
 * Видео и аватары считаются за секунду: цена ролика = цена за секунду x длительность.
 * Seedance «с видео на входе»: по примечанию Kie.ai цена умножается на (вход + выход).
 */
import { AI_CREDIT_MARKUP, RUB_PER_CREDIT, usdRubRate } from "./ai-pricing";

export const KIE_PRICES_CHECKED_AT = "2026-12-15 05:31 MSK";

/** Примерная цена одного кредита Kie в долларах (https://kie.ai/pricing). */
export const KIE_CREDIT_USD = 0.005;

/** Наценка к цене Kie.ai: наша цена = x2. */
export const KIE_PRICE_MULTIPLIER = 2;

export type KiePriceUnit = "image" | "second";

export type KiePriceRow = {
  /** Наш id модели (content-models.ts). */
  ourId: string;
  /** Id модели, который уходит в Kie.ai. */
  kieId: string;
  /** Название модели в прайсе Kie.ai. */
  kieName: string;
  /** Опция: разрешение и условия. */
  option: string;
  unit: KiePriceUnit;
  /** Цена Kie.ai в долларах за единицу. */
  kieUsd: number;
  /** Цена Kie.ai в кредитах Kie за единицу. */
  kieCredits: number;
};

export const KIE_PRICES: readonly KiePriceRow[] = [
  { ourId: "nano-banana-2-lite", kieId: "nano-banana-2-lite", kieName: "nano-banana-2-lite", option: "1K", unit: "image", kieUsd: 0.02, kieCredits: 4 },

  { ourId: "nano-banana-2", kieId: "nano-banana-2", kieName: "Google nano banana 2", option: "1K", unit: "image", kieUsd: 0.04, kieCredits: 8 },
  { ourId: "nano-banana-2", kieId: "nano-banana-2", kieName: "Google nano banana 2", option: "2K", unit: "image", kieUsd: 0.06, kieCredits: 12 },
  { ourId: "nano-banana-2", kieId: "nano-banana-2", kieName: "Google nano banana 2", option: "4K", unit: "image", kieUsd: 0.09, kieCredits: 18 },

  { ourId: "nano-banana-pro", kieId: "nano-banana-pro", kieName: "Google nano banana pro", option: "1K", unit: "image", kieUsd: 0.09, kieCredits: 18 },
  { ourId: "nano-banana-pro", kieId: "nano-banana-pro", kieName: "Google nano banana pro", option: "2K", unit: "image", kieUsd: 0.09, kieCredits: 18 },
  { ourId: "nano-banana-pro", kieId: "nano-banana-pro", kieName: "Google nano banana pro", option: "4K", unit: "image", kieUsd: 0.12, kieCredits: 24 },

  { ourId: "gpt-image-2", kieId: "gpt-image-2-text-to-image", kieName: "gpt image 2", option: "1K, text-to-image", unit: "image", kieUsd: 0.03, kieCredits: 6 },
  { ourId: "gpt-image-2", kieId: "gpt-image-2-text-to-image", kieName: "gpt image 2", option: "2K, text-to-image", unit: "image", kieUsd: 0.05, kieCredits: 10 },
  { ourId: "gpt-image-2", kieId: "gpt-image-2-text-to-image", kieName: "gpt image 2", option: "4K, text-to-image", unit: "image", kieUsd: 0.08, kieCredits: 16 },
  { ourId: "gpt-image-2", kieId: "gpt-image-2-image-to-image", kieName: "gpt image 2", option: "1K, image-to-image", unit: "image", kieUsd: 0.03, kieCredits: 6 },
  { ourId: "gpt-image-2", kieId: "gpt-image-2-image-to-image", kieName: "gpt image 2", option: "2K, image-to-image", unit: "image", kieUsd: 0.05, kieCredits: 10 },
  { ourId: "gpt-image-2", kieId: "gpt-image-2-image-to-image", kieName: "gpt image 2", option: "4K, image-to-image", unit: "image", kieUsd: 0.08, kieCredits: 16 },

  { ourId: "seedance-2-mini", kieId: "bytedance/seedance-2-mini", kieName: "bytedance/seedance-2-mini", option: "720p, без видео на входе", unit: "second", kieUsd: 0.041, kieCredits: 8.2 },
  { ourId: "seedance-2-mini", kieId: "bytedance/seedance-2-mini", kieName: "bytedance/seedance-2-mini", option: "720p, с видео на входе", unit: "second", kieUsd: 0.025, kieCredits: 5 },

  { ourId: "seedance-2-fast", kieId: "bytedance/seedance-2-fast", kieName: "bytedance/seedance-2 fast", option: "720p, без видео на входе", unit: "second", kieUsd: 0.124, kieCredits: 24.8 },
  { ourId: "seedance-2-fast", kieId: "bytedance/seedance-2-fast", kieName: "bytedance/seedance-2 fast", option: "720p, с видео на входе", unit: "second", kieUsd: 0.075, kieCredits: 15 },

  { ourId: "seedance-2-pro", kieId: "bytedance/seedance-2", kieName: "bytedance/seedance-2", option: "720p, без видео на входе", unit: "second", kieUsd: 0.205, kieCredits: 41 },
  { ourId: "seedance-2-pro", kieId: "bytedance/seedance-2", kieName: "bytedance/seedance-2", option: "720p, с видео на входе", unit: "second", kieUsd: 0.125, kieCredits: 25 },
  { ourId: "seedance-2-pro", kieId: "bytedance/seedance-2", kieName: "bytedance/seedance-2", option: "1080p, без видео на входе", unit: "second", kieUsd: 0.51, kieCredits: 102 },
  { ourId: "seedance-2-pro", kieId: "bytedance/seedance-2", kieName: "bytedance/seedance-2", option: "1080p, с видео на входе", unit: "second", kieUsd: 0.31, kieCredits: 62 },
  { ourId: "seedance-2-pro", kieId: "bytedance/seedance-2", kieName: "bytedance/seedance-2", option: "4K, без видео на входе", unit: "second", kieUsd: 1.04, kieCredits: 208 },
  { ourId: "seedance-2-pro", kieId: "bytedance/seedance-2", kieName: "bytedance/seedance-2", option: "4K, с видео на входе", unit: "second", kieUsd: 0.64, kieCredits: 128 },

  { ourId: "seedance-2-5", kieId: "bytedance/seedance-2-5", kieName: "bytedance/seedance-2-5", option: "720p, без видео на входе", unit: "second", kieUsd: 0.315, kieCredits: 63 },
  { ourId: "seedance-2-5", kieId: "bytedance/seedance-2-5", kieName: "bytedance/seedance-2-5", option: "720p, с видео на входе", unit: "second", kieUsd: 0.19, kieCredits: 38 },
  { ourId: "seedance-2-5", kieId: "bytedance/seedance-2-5", kieName: "bytedance/seedance-2-5", option: "1080p, без видео на входе", unit: "second", kieUsd: 0.79, kieCredits: 158 },
  { ourId: "seedance-2-5", kieId: "bytedance/seedance-2-5", kieName: "bytedance/seedance-2-5", option: "1080p, с видео на входе", unit: "second", kieUsd: 0.475, kieCredits: 95 },

  { ourId: "google-omni-flash", kieId: "google/gemini-omni-flash-1-2", kieName: "google/gemini-omni-flash-1-2", option: "720p", unit: "second", kieUsd: 0.045, kieCredits: 9 },

  { ourId: "kling-avatar", kieId: "kling/ai-avatar-standard", kieName: "Kling AI Avatar", option: "Standard 720p", unit: "second", kieUsd: 0.0505, kieCredits: 10.1 },
];

const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

/** Строка цены для модели и опции (без учёта регистра). */
export function kiePriceRow(ourId: string, option: string): KiePriceRow | undefined {
  const o = option.trim().toLowerCase();
  return KIE_PRICES.find((r) => r.ourId === ourId && r.option.toLowerCase() === o);
}

/** Наша цена x2 в долларах за единицу (картинка или секунда). */
export function kiePriceX2Usd(row: KiePriceRow): number {
  return round6(row.kieUsd * KIE_PRICE_MULTIPLIER);
}

/** Наша цена x2 в кредитах Kie за единицу. */
export function kiePriceX2KieCredits(row: KiePriceRow): number {
  return round6(row.kieCredits * KIE_PRICE_MULTIPLIER);
}

/**
 * Наша цена x2 в кредитах xReels по формуле проекта (creditsForCost в ai-pricing.ts):
 * max(1, ceil(доллары x курс x наценка / рублей за кредит)). units - число картинок или секунд.
 */
export function kiePriceX2AppCredits(row: KiePriceRow, units = 1, rate = usdRubRate()): number {
  const n = Number.isFinite(units) && units > 0 ? units : 1;
  const rub = row.kieUsd * n * rate * AI_CREDIT_MARKUP;
  return Math.max(1, Math.ceil(rub / RUB_PER_CREDIT - 1e-9));
}
