import { hasActiveSubscription, type SubscriptionProfile } from "./subscription";

type Offers = { backings?: string | undefined; full?: string | undefined };
type ActiveProfile = SubscriptionProfile & { lava_contract_id: string | null };
type Purchase = { user_id: string; contract_id: string; provider: string; offer_id: string };
export type VerifiedProductionOffer = "backings" | "full";

const uuid = (value: string | undefined | null): string | null =>
  value && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value) ? value.toLowerCase() : null;

function configuredOffers(offers: Offers) {
  const backings = uuid(offers.backings);
  const full = uuid(offers.full);
  return backings && backings === full ? { backings: null, full: null } : { backings, full };
}

/** Identifies a new plan only from an exact provider-confirmed contract and canonical offer id. */
export function verifiedProductionOffer(
  userId: string,
  profile: ActiveProfile | null,
  purchase: Purchase | null,
  offers: Offers,
  now = Date.now(),
): VerifiedProductionOffer | null {
  if (!profile || !hasActiveSubscription(profile, now) || !purchase || purchase.provider !== "lava") return null;
  const contractId = uuid(profile.lava_contract_id);
  if (!contractId || uuid(purchase.user_id) !== uuid(userId) || !uuid(userId) || uuid(purchase.contract_id) !== contractId) return null;
  const offer = uuid(purchase.offer_id);
  if (!offer) return null;
  const configured = configuredOffers(offers);
  if (offer === configured.backings) return "backings";
  if (offer === configured.full) return "full";
  return null;
}

type Dependencies = {
  enabled: boolean;
  pilotEnabled: boolean;
  offers: Offers;
  now?: number;
  isAdmin: (userId: string) => Promise<boolean>;
  loadProfile: (userId: string) => Promise<ActiveProfile | null>;
  loadPurchase: (userId: string, contractId: string) => Promise<Purchase | null>;
};

const real: () => Dependencies = () => ({
  enabled: process.env["YAPING_ENABLED"] === "1",
  pilotEnabled: process.env["YAPING_PILOT_ENABLED"] === "1",
  offers: {
    backings: process.env["LAVA_BACKINGS_OFFER_ID"],
    full: process.env["LAVA_FULL_OFFER_ID"],
  },
  isAdmin: async (userId) => {
    const [{ supabaseAdmin }, { loadUserFeatures }] = await Promise.all([
      import("@/integrations/supabase/client.server"), import("./user-features"),
    ]);
    return (await loadUserFeatures(supabaseAdmin, userId)).admin;
  },
  loadProfile: async (userId) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin.from("profiles")
      .select("subscription_status,subscription_expires_at,lava_contract_id").eq("user_id", userId).maybeSingle();
    if (error) throw new Error("Production entitlement lookup failed");
    return data;
  },
  loadPurchase: async (userId, contractId) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin.from("verified_production_purchases")
      .select("user_id,contract_id,provider,offer_id").eq("user_id", userId).eq("contract_id", contractId).maybeSingle();
    if (error) throw new Error("Production entitlement lookup failed");
    return data;
  },
});

/** Independent of the Yaping rollout: a verified Backings purchase never unlocks Full tools. */
export async function resolveVerifiedProductionOffer(userId: string, deps = real(), strict = false): Promise<VerifiedProductionOffer | null> {
  const configured = configuredOffers(deps.offers);
  if (strict && ((deps.offers.backings && !configured.backings) || (deps.offers.full && !configured.full))) {
    throw new Error("Invalid configured production offer");
  }
  if (!uuid(userId) || (!configured.backings && !configured.full)) return null;
  try {
    const profile = await deps.loadProfile(userId);
    const contractId = uuid(profile?.lava_contract_id);
    if (!profile || !contractId || !hasActiveSubscription(profile, deps.now)) return null;
    const purchase = await deps.loadPurchase(userId, contractId);
    return verifiedProductionOffer(userId, profile, purchase, deps.offers, deps.now);
  } catch (error) {
    if (strict) throw error;
    // Missing verification data is not a paid entitlement.
    return null;
  }
}

export async function readYapingEntitlement(userId: string, deps = real()): Promise<{
  allowed: boolean;
  verifiedOffer: VerifiedProductionOffer | null;
}> {
  const verifiedOffer = await resolveVerifiedProductionOffer(userId, deps);
  if (!uuid(userId) || (!deps.enabled && !deps.pilotEnabled)) return { allowed: false, verifiedOffer };
  try {
    if (await deps.isAdmin(userId)) return { allowed: true, verifiedOffer };
  } catch {
    // An admin lookup failure never grants pilot access.
  }
  return { allowed: deps.enabled && verifiedOffer !== null, verifiedOffer };
}

export async function canUseYapingProduction(userId: string): Promise<boolean> {
  return (await readYapingEntitlement(userId)).allowed;
}
