/** Existing active subscriptions are legacy until the separate Backings offer is enabled.
 * At cutover, replace this with a verified plan entitlement before enabling new checkout.
 * Do not infer entitlements from a displayed price.
 */
export function hasLegacyProductionAccess(access: { activeLegacy: boolean; admin: boolean }): boolean {
  return access.admin || access.activeLegacy;
}

export const LAUNCH_SUBSCRIPTION_RUB = { backings: "1 690 ₽", full: "4 990 ₽" } as const;
/** International checkout prices are not confirmed; never quote a converted RUB amount. */
export const INTERNATIONAL_SUBSCRIPTION_PRICE_NOTICE = "Price available at launch";
export const FULL_MONTHLY_CREDITS = 2500;
