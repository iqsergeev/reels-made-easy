export type SubscriptionProfile = {
  subscription_status: string;
  subscription_expires_at: string | null;
};

/** За сколько дней до конца тарифа подсвечиваем дату и предлагаем продлить. */
export const RENEW_SOON_DAYS = 5;

/** Сколько полных или неполных суток осталось до конца тарифа (0 — уже закончился). */
export function subscriptionDaysLeft(expiresAt: string, now = Date.now()): number {
  return Math.max(0, Math.ceil((Date.parse(expiresAt) - now) / 86_400_000));
}

export function subscriptionRenewSoon(expiresAt: string, now = Date.now()): boolean {
  return subscriptionDaysLeft(expiresAt, now) <= RENEW_SOON_DAYS;
}

export function hasActiveSubscription(profile: SubscriptionProfile | null, now = Date.now()): boolean {
  return profile?.subscription_status === "active" &&
    profile.subscription_expires_at !== null &&
    Date.parse(profile.subscription_expires_at) > now;
}
