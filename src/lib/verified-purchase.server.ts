import type { SupabaseClient } from "@supabase/supabase-js";

const uuid = (value: string | undefined | null): string | null =>
  value && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value) ? value.toLowerCase() : null;

/**
 * Пишет подтверждённую покупку нового тарифа. Пользователя берём из профиля
 * после apply_lava_subscription: контракт уже сохранён, почта в profiles не лежит.
 * Повтор того же контракта не создаёт вторую строку.
 */
export async function recordVerifiedProductionPurchase(
  db: SupabaseClient,
  purchase: { email: string; contractId: string; offerId: string },
): Promise<string | null> {
  const contractId = uuid(purchase.contractId);
  const offerId = uuid(purchase.offerId);
  if (!contractId || !offerId) return "invalid";
  const { data: profile, error: profileError } = await db
    .from("profiles")
    .select("user_id, lava_contract_id")
    .eq("lava_contract_id", contractId)
    .maybeSingle();
  if (profileError) throw new Error("Purchase profile lookup failed");
  const userId = uuid((profile as { user_id?: string } | null)?.user_id);
  if (!userId) {
    const { data: existing, error: existingError } = await db
      .from("verified_production_purchases")
      .select("contract_id")
      .eq("contract_id", contractId)
      .maybeSingle();
    if (existingError) throw new Error("Purchase lookup failed");
    return existing ? "duplicate_or_older" : "missing_profile";
  }
  const { error } = await db.from("verified_production_purchases").upsert(
    {
      contract_id: contractId,
      user_id: userId,
      provider: "lava",
      offer_id: offerId,
    },
    { onConflict: "contract_id", ignoreDuplicates: true },
  );
  if (error) throw new Error("Purchase record failed");
  return "applied";
}
