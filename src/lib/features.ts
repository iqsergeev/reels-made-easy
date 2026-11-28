import type { UserFeatures } from "@/lib/user-features";

/**
 * Вкладки «Охватные ролики» (блок «Трендовые ролики») и «Экспертные ролики».
 * false - скрыты у всех, включая админа: в «Цехе» остаются только ролики из экспресс-распаковки.
 * Код, шаблоны и данные пользователей остаются. Чтобы снова открыть, поставь true.
 */
export const SHOW_TREND_AND_EXPERT_REELS = false;

/** Раздел виден только когда он снова открыт всем; админу отдельного доступа нет. */
export function canSeeTrendAndExpertReels(_isAdmin?: boolean): boolean {
  return SHOW_TREND_AND_EXPERT_REELS;
}

/**
 * Сборка и база охватных роликов: нужен и персональный флаг reach_reels,
 * и общий доступ к разделу (открыт всем или это админ).
 */
export function canUseReachStudio(features: UserFeatures): boolean {
  return features.reach && canSeeTrendAndExpertReels(features.admin);
}

/**
 * В воронке пункты 2 и 3 (индексы 1 и 2) - про базу охватных/трендовых
 * и про экспертные ролики. Пока разделы скрыты, эти тезисы не показываем.
 */
export function visibleFunnelBenefits(
  benefits: readonly string[],
  showTrendAndExpert: boolean,
): readonly string[] {
  if (showTrendAndExpert) return benefits;
  return benefits.filter((_, i) => i !== 1 && i !== 2);
}

/**
 * Нарезка видео с YouTube (вкладка «Нарезка видео» в «Цехе», вход по ссылке).
 * false - скрыта у всех: код, воркер и данные остаются, в интерфейсе раздела нет.
 * Чтобы снова открыть, поставь true - больше ничего менять не нужно.
 */
export const YOUTUBE_CUTS_ENABLED = false;

/** Раздел нарезки виден, только если флаг снова открыт. */
export function canSeeYoutubeCuts(enabled = YOUTUBE_CUTS_ENABLED): boolean {
  return enabled;
}

const PAYWALL_CUTS_RE = /нарезк|YouTube cuts/i;

/** Пункты тарифа без нарезки с YouTube, пока раздел скрыт. */
export function visiblePaywallIncludes(
  items: readonly string[],
  youtubeCutsEnabled = YOUTUBE_CUTS_ENABLED,
): readonly string[] {
  if (youtubeCutsEnabled) return items;
  return items.filter((item) => !PAYWALL_CUTS_RE.test(item));
}
