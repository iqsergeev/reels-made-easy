/**
 * Чистые функции расчёта динамического ценообразования и выбора минимальной закупки
 * среди активных провайдеров. Без сети и побочных эффектов.
 */
import { DEFAULT_USD_RUB_RATE, RUB_PER_CREDIT } from "../ai-pricing";
import {
  PROVIDER_OFFERS,
  getMarkupMultiplier,
  getModelPricingTier,
} from "./provider-routes";
import type {
  PricingTier,
  ProviderId,
  ProviderOffer,
  RoutingCandidate,
  RoutingDecision,
} from "./types";

/**
 * Защитный потолок фолбэка: запасной провайдер не может быть дороже лучшего более чем на 30%,
 * чтобы генерация никогда не уходила в минус.
 */
export const MAX_FALLBACK_COST_RATIO = 1.3;

/**
 * Максимальная скидка для клиента от базовой (100%) цены модели - 20%.
 * Клиентская цена не может быть ниже 80% от базовой: дополнительная экономия
 * от дешёвой закупки остаётся в маржу платформы.
 */
export const MAX_CLIENT_DISCOUNT = 0.2;
export const CLIENT_PRICE_FLOOR_RATIO = 1 - MAX_CLIENT_DISCOUNT; // 0.8

export type OfferResolveOptions = {
  /** Разрешение/вариант ("1K", "2K", "4K", "480p", "720p", "1080p"). */
  variant?: string;
  /** Если передано, используется вместо стандартного PROVIDER_OFFERS (удобно для тестов и суточной сверки). */
  offers?: readonly ProviderOffer[];
};

/**
 * Актуальный курс USD -> RUB:
 * приоритет USD_TO_RUB -> AI_USD_RUB_RATE -> DEFAULT_USD_RUB_RATE (100).
 */
export function generationUsdRubRate(
  env: Record<string, string | undefined> | undefined =
    typeof process !== "undefined" ? process.env : undefined,
): number {
  const raw = (env?.["USD_TO_RUB"] ?? env?.["AI_USD_RUB_RATE"])?.trim().replace(",", ".");
  const n = raw ? Number(raw) : NaN;
  return Number.isFinite(n) && n > 0 && n < 100_000 ? n : DEFAULT_USD_RUB_RATE;
}

export function ceilCredits(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 1;
  return Math.max(1, Math.ceil(value - 1e-9));
}

/**
 * Применяет правило пола скидки:
 * clientPrice = max(round(baselinePrice * 0.80), round(lowestProcurementCost * markup)).
 *
 * - Если закупка упала на 90%, клиент платит 80% от базовой цены (макс. скидка 20%).
 * - Если закупка даёт скидку 10%, клиент получает 90% от базовой цены.
 * - Если закупка выросла, клиентская цена поднимается по формуле 2.0x / 2.5x.
 */
export function applyClientDiscountFloor(
  rawProcurementCredits: number,
  baselineCredits?: number | null,
  floorRatio: number = CLIENT_PRICE_FLOOR_RATIO,
): number {
  const procurementPrice = Math.max(1, Math.round(rawProcurementCredits));
  if (baselineCredits == null || !Number.isFinite(baselineCredits) || baselineCredits <= 0) {
    return procurementPrice;
  }
  const floorPrice = Math.max(1, Math.round(baselineCredits * floorRatio));
  return Math.max(floorPrice, procurementPrice);
}

function normalizeVariant(modelId: string, variant?: string): string {
  const v = (variant ?? "").trim();
  if (v) return v;
  // Дефолтные варианты по типу модели
  if (
    modelId === "nano-banana-2-lite" ||
    modelId === "nano-banana-2" ||
    modelId === "nano-banana-pro" ||
    modelId === "gpt-image-2" ||
    modelId === "muse-image-2"
  ) {
    return "1K";
  }
  return "720p";
}

/**
 * Возвращает базовое (100% legacy) предложение для модели и варианта.
 */
export function resolveBaselineOffer(
  modelId: string,
  variant?: string,
  offers: readonly ProviderOffer[] = PROVIDER_OFFERS,
): ProviderOffer | null {
  const v = normalizeVariant(modelId, variant);
  return (
    offers.find((o) => o.provider === "kie" && o.modelId === modelId && o.variant === v) ??
    offers.find((o) => o.provider === "kie" && o.modelId === modelId) ??
    null
  );
}

/**
 * Базовая (100%) цена за 1 единицу в кредитах xReels (legacy 2.0x при базовом курсе 100).
 */
export function resolveBaselineUnitCredits(
  modelId: string,
  variant?: string,
  offers: readonly ProviderOffer[] = PROVIDER_OFFERS,
): number | null {
  const base = resolveBaselineOffer(modelId, variant, offers);
  if (!base) return null;
  return (base.costUsd * DEFAULT_USD_RUB_RATE * 2.0) / RUB_PER_CREDIT;
}

/**
 * Возвращает все подходящие предложения активных провайдеров,
 * отсортированные по возрастанию закупочной цены USD (при равной цене - по priority).
 */
export function resolveOffers(
  modelId: string,
  options: OfferResolveOptions = {},
  activeProviders: readonly ProviderId[],
): ProviderOffer[] {
  if (!activeProviders.length) return [];
  const activeSet = new Set<ProviderId>(activeProviders);
  const catalog = options.offers ?? PROVIDER_OFFERS;
  const variant = normalizeVariant(modelId, options.variant);

  const exact = catalog.filter(
    (o) => o.modelId === modelId && o.variant === variant && activeSet.has(o.provider),
  );
  const list =
    exact.length > 0
      ? exact
      : catalog.filter((o) => o.modelId === modelId && activeSet.has(o.provider));

  return [...list].sort((a, b) => {
    if (a.costUsd !== b.costUsd) return a.costUsd - b.costUsd;
    return a.priority - b.priority;
  });
}

/**
 * Выбирает самое дешёвое предложение для (modelId, variant) среди активных провайдеров.
 */
export function resolveBestOffer(
  modelId: string,
  options: OfferResolveOptions = {},
  activeProviders: readonly ProviderId[],
): ProviderOffer | null {
  const sorted = resolveOffers(modelId, options, activeProviders);
  return sorted[0] ?? null;
}

/**
 * Клиентская цена за 1 единицу (1 картинку или 1 секунду) в кредитах xReels
 * с учётом наценки (2.0x / 2.5x) и пола скидки (не ниже 80% от базовой цены модели).
 */
export function calculateClientCredits(
  offer: ProviderOffer,
  tier: PricingTier = getModelPricingTier(offer.modelId, offer.variant),
  fxRate: number = generationUsdRubRate(),
  baselineUnitCredits?: number | null,
): number {
  const markup = getMarkupMultiplier(tier);
  const raw = (offer.costUsd * fxRate * markup) / RUB_PER_CREDIT;
  const baseline =
    baselineUnitCredits !== undefined
      ? baselineUnitCredits
      : resolveBaselineUnitCredits(offer.modelId, offer.variant);
  return applyClientDiscountFloor(raw, baseline);
}

/**
 * Дробная клиентская ставка за 1 единицу (до округления и пола) - нужна для точных промежуточных расчётов.
 */
export function calculateExactUnitCredits(
  costUsd: number,
  tier: PricingTier,
  fxRate: number = generationUsdRubRate(),
): number {
  const markup = getMarkupMultiplier(tier);
  return (costUsd * fxRate * markup) / RUB_PER_CREDIT;
}

export type GenerationBillingInput = {
  /** Количество картинок (для image). */
  count?: number;
  /** Длительность видео в секундах (для video). */
  duration?: number;
  /** Длительность входных видео-референсов в секундах (для video). */
  inputVideoSeconds?: number;
  /** Длительность речи в секундах (для avatar). */
  speechSeconds?: number;
};

function computeOfferTotalUsd(offer: ProviderOffer, billing: GenerationBillingInput): number {
  if (offer.modelId === "kling-avatar") {
    const seconds = billing.speechSeconds && billing.speechSeconds > 0 ? billing.speechSeconds : 30;
    return offer.costUsd * seconds;
  }
  const duration = Math.max(1, billing.duration ?? 5);
  const inputSec = billing.inputVideoSeconds && billing.inputVideoSeconds > 0 ? billing.inputVideoSeconds : 0;
  if (inputSec > 0) {
    if (offer.modelId === "happywan-prime") {
      const inUsd = offer.inputVideoCostUsd ?? offer.costUsd * 0.6;
      return offer.costUsd * duration + inUsd * inputSec;
    }
    if (offer.modelId === "happywan") {
      return offer.costUsd * (duration + inputSec);
    }
    if (offer.withVideoCostUsd !== undefined) {
      return offer.withVideoCostUsd * (duration + inputSec);
    }
  }
  return offer.costUsd * duration;
}

/**
 * Полная клиентская цена генерации в кредитах xReels для выбранного предложения
 * с учётом наценки (2.0x / 2.5x) и правила пола скидки (макс. скидка 20% от базовой цены).
 */
export function calculateTotalClientCredits(
  offer: ProviderOffer,
  billing: GenerationBillingInput = {},
  tier: PricingTier = getModelPricingTier(offer.modelId, offer.variant),
  fxRate: number = generationUsdRubRate(),
  baselineTotalCredits?: number | null,
): number {
  const markup = getMarkupMultiplier(tier);
  if (offer.unit === "image") {
    const unit = calculateClientCredits(offer, tier, fxRate, baselineTotalCredits);
    const count = Math.max(1, Math.floor(billing.count ?? 1));
    return unit * count;
  }

  const rawTotal = (computeOfferTotalUsd(offer, billing) * fxRate * markup) / RUB_PER_CREDIT;
  let baseline = baselineTotalCredits;
  if (baseline === undefined) {
    const baseOffer = resolveBaselineOffer(offer.modelId, offer.variant);
    baseline = baseOffer
      ? (computeOfferTotalUsd(baseOffer, billing) * DEFAULT_USD_RUB_RATE * 2.0) / RUB_PER_CREDIT
      : null;
  }
  return applyClientDiscountFloor(rawTotal, baseline);
}

/**
 * Строит полное решение маршрутизации: лучший провайдер + допустимые фолбэки (<= 1.3x)
 * + заблокированные фолбэки (> 1.3x).
 */
export function buildRoutingDecision(
  modelId: string,
  options: OfferResolveOptions = {},
  activeProviders: readonly ProviderId[],
  fxRate: number = generationUsdRubRate(),
  maxFallbackCostRatio: number = MAX_FALLBACK_COST_RATIO,
): RoutingDecision | null {
  const offers = resolveOffers(modelId, options, activeProviders);
  const bestOffer = offers[0];
  if (!bestOffer) return null;

  const tier = getModelPricingTier(modelId, bestOffer.variant);
  const markupMultiplier = getMarkupMultiplier(tier);
  const baseline = resolveBaselineUnitCredits(modelId, bestOffer.variant, options.offers);

  const candidates: RoutingCandidate[] = offers.map((offer) => {
    const ratioToBest = bestOffer.costUsd > 0 ? offer.costUsd / bestOffer.costUsd : 1;
    const withinFallbackCap = ratioToBest <= maxFallbackCostRatio + 1e-9;
    return {
      offer,
      clientCreditsPerUnit: calculateClientCredits(offer, tier, fxRate, baseline),
      ratioToBest: Math.round(ratioToBest * 1000) / 1000,
      withinFallbackCap,
    };
  });

  return {
    modelId,
    variant: bestOffer.variant,
    tier,
    markupMultiplier,
    bestOffer,
    candidates,
    fallbackCandidates: candidates.slice(1).filter((c) => c.withinFallbackCap),
    blockedFallbacks: candidates.slice(1).filter((c) => !c.withinFallbackCap),
  };
}

export type PricingComparisonRow = {
  modelId: string;
  variant: string;
  unit: "image" | "second";
  tier: PricingTier;
  markupMultiplier: number;
  /** Текущая (legacy) цена за 1 единицу в xReels (Kie 2.0x). */
  legacyCreditsPerUnit: number;
  /** Закупка Kie в USD. */
  kieCostUsd: number;
  /** Выбранный самый дешёвый провайдер среди activeProviders. */
  bestProvider: ProviderId;
  /** Минимальная закупка в USD. */
  bestCostUsd: number;
  /** Новая расчётная цена за 1 единицу в кредитах xReels (с учётом 2.0x / 2.5x и пола 80%). */
  newCreditsPerUnit: number;
  /** Изменение в кредитах (отрицательное = дешевле для клиента). */
  deltaCredits: number;
  /** Изменение в процентах (округлено до целого). */
  deltaPct: number;
};

/**
 * Сравнивает текущую (legacy Kie 2.0x) цену всех 14 моделей с новой динамической ценой
 * (2.0x base / 2.5x top от минимума среди activeProviders с полом 80% от базовой цены).
 */
export function comparePricingWithLegacy(
  activeProviders: readonly ProviderId[],
  fxRate: number = generationUsdRubRate(),
  offers: readonly ProviderOffer[] = PROVIDER_OFFERS,
): PricingComparisonRow[] {
  const kieOffers = offers.filter((o) => o.provider === "kie");
  const rows: PricingComparisonRow[] = [];

  for (const kie of kieOffers) {
    const best = resolveBestOffer(kie.modelId, { variant: kie.variant, offers }, activeProviders);
    if (!best) continue;
    const tier = getModelPricingTier(kie.modelId, kie.variant);
    const markupMultiplier = getMarkupMultiplier(tier);
    // Legacy: 1 кредит = 1 ₽ при курсе 100 -> ровно 2.0x от базовой закупки
    const legacyExact = (kie.costUsd * DEFAULT_USD_RUB_RATE * 2.0) / RUB_PER_CREDIT;
    const legacyCreditsPerUnit = Math.round(legacyExact * 100) / 100;
    const newCreditsPerUnit = calculateClientCredits(best, tier, fxRate, legacyExact);
    const deltaCredits = Math.round((newCreditsPerUnit - legacyCreditsPerUnit) * 100) / 100;
    const deltaPct =
      legacyCreditsPerUnit > 0
        ? Math.round(((newCreditsPerUnit - legacyCreditsPerUnit) / legacyCreditsPerUnit) * 100)
        : 0;

    rows.push({
      modelId: kie.modelId,
      variant: kie.variant,
      unit: kie.unit,
      tier,
      markupMultiplier,
      legacyCreditsPerUnit,
      kieCostUsd: kie.costUsd,
      bestProvider: best.provider,
      bestCostUsd: best.costUsd,
      newCreditsPerUnit,
      deltaCredits,
      deltaPct,
    });
  }

  return rows;
}
