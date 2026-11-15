export type SubscriptionProfile = {
  subscription_status: string;
  subscription_expires_at: string | null;
};

export function hasActiveSubscription(profile: SubscriptionProfile | null, now = Date.now()): boolean {
  return profile?.subscription_status === "active" &&
    profile.subscription_expires_at !== null &&
    Date.parse(profile.subscription_expires_at) > now;
}

/** Аддон автопубликации (590 ₽). Не следует из основной подписки 1 590 ₽. */
export type AutopostProfile = {
  autopost_status: string;
  autopost_expires_at: string | null;
};

export function hasActiveAutopost(profile: AutopostProfile | null, now = Date.now()): boolean {
  return profile?.autopost_status === "active" &&
    profile.autopost_expires_at !== null &&
    Date.parse(profile.autopost_expires_at) > now;
}
