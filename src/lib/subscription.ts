export type SubscriptionProfile = {
  subscription_status: string;
  subscription_expires_at: string | null;
};

export function hasActiveSubscription(profile: SubscriptionProfile | null, now = Date.now()): boolean {
  return profile?.subscription_status === "active" &&
    profile.subscription_expires_at !== null &&
    Date.parse(profile.subscription_expires_at) > now;
}
