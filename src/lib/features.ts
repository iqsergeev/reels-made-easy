import type { UserFeatures } from "@/lib/user-features";

/**
 * Вкладки «Охватные ролики» (блок «Трендовые ролики») и «Экспертные ролики».
 * false - скрыты у обычных пользователей; админ (is_admin) видит их как раньше.
 * Чтобы снова открыть всем, поставь true - больше ничего менять не нужно.
 */
export const SHOW_TREND_AND_EXPERT_REELS = false;

/** Раздел виден, если он снова открыт всем или это админ. */
export function canSeeTrendAndExpertReels(isAdmin: boolean): boolean {
  return SHOW_TREND_AND_EXPERT_REELS || isAdmin;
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
