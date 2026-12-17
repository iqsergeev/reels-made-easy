import { hasLegacyProductionAccess } from "./production-launch";

/** The private user id is taken from the authenticated server context, never from the request payload. */
export async function canUseLegacyProduction(userId: string): Promise<boolean> {
  try {
    const [{ supabaseAdmin }, { loadUserFeatures }, { loadUnpackPaid }] = await Promise.all([
      import("@/integrations/supabase/client.server"), import("./user-features"), import("./unpack.server"),
    ]);
    const features = await loadUserFeatures(supabaseAdmin, userId);
    if (features.admin) return true;
    const { resolveVerifiedProductionOffer } = await import("./yaping-entitlement.server");
    if ((await resolveVerifiedProductionOffer(userId, undefined, true)) === "backings") return false;
    return hasLegacyProductionAccess({ admin: false, activeLegacy: await loadUnpackPaid(userId) });
  } catch {
    return false;
  }
}
