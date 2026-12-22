/**
 * Визуальное разграничение доступа на стартовом экране нового чата OKI:
 * 1) free - бесплатная подписка;
 * 2) basic - «Базовый» (1 690 ₽/мес);
 * 3) full - «Полный доступ» (4 990 ₽/мес) или владелец.
 *
 * Права на сервере этот модуль не меняет - только отображение замков,
 * переход в раздел подписки и видимость мобильной стрелки прокрутки к шаблонам.
 * Карточки с неопределённым в коде распределением помечены как "unspecified"
 * и остаются без замка до решения владельца.
 */

import type { OkiScenarioPreviewId } from "./oki-scenario-cards";

export type OkiSubscriptionTier = "free" | "basic" | "full";
export type OkiRequiredTier = "free" | "basic" | "full" | "unspecified";
export type OkiTemplateGalleryKind = "neural" | "carousels" | "images";

const TIER_RANK: Record<OkiSubscriptionTier, number> = {
  free: 0,
  basic: 1,
  full: 2,
};

/**
 * Распределение 12 карточек сценариев нового чата строго по существующему коду:
 * - free: backing-video (demo-limit.ts: 5 подложек, isProductionKindOpen("backing")),
 *   yapping (demo-limit.ts: 5 сценариев Яппинга в демо-доступе, безлимит на «Базовом» и «Полном доступе»),
 *   unpack (demo-limit.ts: 5 бесплатных вопросов, oki-sales.ts: база знаний).
 * - basic: account-audit (account-analysis.ts: analysisEntry открыт при plan === "active" || admin).
 * - full: montage-footage (ProductionKindsGrid: expert = legacyAccess),
 *   neural-video (ProductionKindsGrid: neural = legacyAccess; oki-sales.ts),
 *   script-video (avatar-video.server.ts: onlyBackings -> "subscription"; support.server.ts),
 *   carousel (ProductionKindsGrid: carousels = legacyAccess; support.server.ts).
 * - unspecified (оставлены без замка до решения Александра):
 *   content-studio, hooks-30, mediaplan-30, reels-teardown.
 */
export const OKI_SCENARIO_CARD_ACCESS: Record<OkiScenarioPreviewId, OkiRequiredTier> = {
  "backing-video": "free",
  yapping: "free",
  "montage-footage": "full",
  "neural-video": "full",
  "script-video": "full",
  "content-studio": "unspecified",
  "hooks-30": "unspecified",
  carousel: "full",
  "mediaplan-30": "unspecified",
  unpack: "free",
  "account-audit": "basic",
  "reels-teardown": "unspecified",
};

/** Витрины шаблонов под карточками сценариев: все 3 формата требуют «Полный доступ» (ProductionKindsGrid + support.server.ts). */
export const OKI_TEMPLATE_GALLERY_ACCESS: Record<OkiTemplateGalleryKind, OkiRequiredTier> = {
  neural: "full",
  carousels: "full",
  images: "full",
};

export function resolveOkiSubscriptionTier(params: {
  plan?: "active" | "demo" | undefined;
  admin?: boolean | undefined;
  legacyProductionAccess?: boolean | undefined;
}): OkiSubscriptionTier {
  if (params.admin) return "full";
  if (params.plan === "demo") return "free";
  return params.legacyProductionAccess === false ? "basic" : "full";
}

export function isTierLocked(required: OkiRequiredTier, current: OkiSubscriptionTier): boolean {
  if (required === "free" || required === "unspecified") return false;
  return TIER_RANK[current] < TIER_RANK[required];
}

export function isOkiScenarioCardLocked(
  cardId: OkiScenarioPreviewId,
  tier: OkiSubscriptionTier,
): boolean {
  return isTierLocked(OKI_SCENARIO_CARD_ACCESS[cardId], tier);
}

export function getOkiScenarioLockedTier(
  cardId: OkiScenarioPreviewId,
  tier: OkiSubscriptionTier,
): "basic" | "full" | null {
  const req = OKI_SCENARIO_CARD_ACCESS[cardId];
  if (req !== "basic" && req !== "full") return null;
  return isTierLocked(req, tier) ? req : null;
}

export function isOkiTemplateKindLocked(
  kind: OkiTemplateGalleryKind,
  tier: OkiSubscriptionTier,
): boolean {
  return isTierLocked(OKI_TEMPLATE_GALLERY_ACCESS[kind], tier);
}

export function okiRequiredTierBadge(
  required: "basic" | "full",
  lang: "ru" | "en" = "ru",
): string {
  if (lang === "en") {
    return required === "basic" ? "Basic" : "Full access";
  }
  return required === "basic" ? "В «Базовом»" : "Полный доступ";
}

export function okiLockedAriaHint(
  title: string,
  required: "basic" | "full",
  lang: "ru" | "en" = "ru",
): string {
  if (lang === "en") {
    const planName = required === "basic" ? "Basic" : "Full access";
    return `${title} - available in ${planName} subscription. Click to open subscription`;
  }
  const planName = required === "basic" ? "«Базовый»" : "«Полный доступ»";
  return `${title} - доступно в подписке ${planName}. Нажми, чтобы открыть подписку`;
}

export type TemplatesScrollHintMetrics = {
  scrollHeight: number;
  clientHeight: number;
  scrollTop: number;
  /** Расстояние от верхнего края видимой области ленты до верхнего края блока шаблонов (px). */
  templatesTopInViewport?: number | null;
};

/**
 * Показывать ли мобильную стрелку «Шаблоны ниже» на стартовом экране нового чата.
 * Скрывается, если прокручивать нечего, если лента в самом низу, или если блок шаблонов уже вошёл в видимую область.
 */
export function shouldShowTemplatesScrollHint(metrics: TemplatesScrollHintMetrics): boolean {
  const { scrollHeight, clientHeight, scrollTop, templatesTopInViewport } = metrics;
  if (clientHeight <= 0 || scrollHeight - clientHeight <= 24) return false;
  if (scrollHeight - (scrollTop + clientHeight) <= 24) return false;
  if (typeof templatesTopInViewport === "number" && templatesTopInViewport <= clientHeight - 64) {
    return false;
  }
  return true;
}
