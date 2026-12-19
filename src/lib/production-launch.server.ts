/** The private user id is taken from the authenticated server context, never from the request payload. */
export async function canUseLegacyProduction(userId: string): Promise<boolean> {
  try {
    const [{ supabaseAdmin }, { loadUserFeatures }] = await Promise.all([
      import("@/integrations/supabase/client.server"), import("./user-features"),
    ]);
    const features = await loadUserFeatures(supabaseAdmin, userId);
    if (features.admin) return true;
    const { resolveVerifiedProductionOffer } = await import("./yaping-entitlement.server");
    return (await resolveVerifiedProductionOffer(userId, undefined, true)) === "full";
  } catch {
    return false;
  }
}
