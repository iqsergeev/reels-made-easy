import type { SubscriptionTier } from "./subscription";

const UUID_RE = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function normalizeUuid(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed && UUID_RE.test(trimmed) ? trimmed.toLowerCase() : null;
}

/**
 * Определяет уровень подписки по offer_id из verified_production_purchases
 * и переменным окружения LAVA_*_OFFER_ID / LAVA_OFFER_*_ONETIME.
 */
export function resolveSubscriptionTierFromOfferId(
  offerId: string | null | undefined,
  env: Record<string, string | undefined> = process.env,
): SubscriptionTier | null {
  const offer = normalizeUuid(offerId);
  if (!offer) return null;

  const fullIds = new Set(
    [normalizeUuid(env["LAVA_FULL_OFFER_ID"]), normalizeUuid(env["LAVA_OFFER_FULL_ONETIME"])].filter(
      (id): id is string => Boolean(id),
    ),
  );
  const backingsIds = new Set(
    [normalizeUuid(env["LAVA_BACKINGS_OFFER_ID"]), normalizeUuid(env["LAVA_OFFER_BACKINGS_ONETIME"])].filter(
      (id): id is string => Boolean(id),
    ),
  );

  // Защита от коллизии конфига: один и тот же UUID не может означать оба уровня.
  for (const id of fullIds) {
    if (backingsIds.has(id)) return null;
  }

  if (fullIds.has(offer)) return "full";
  if (backingsIds.has(offer)) return "backings";
  return null;
}

/**
 * Читает активный уровень подписки пользователя через service_role
 * (таблица verified_production_purchases закрыта RLS от клиентской сессии).
 */
export async function loadActiveSubscriptionTier(
  userId: string,
  active: boolean,
  env: Record<string, string | undefined> = process.env,
): Promise<SubscriptionTier | null> {
  if (!active || !normalizeUuid(userId)) return null;
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: profile, error: profileErr } = await supabaseAdmin
      .from("profiles")
      .select("lava_contract_id")
      .eq("user_id", userId)
      .maybeSingle();
    if (profileErr) return null;

    const contractId = normalizeUuid(profile?.lava_contract_id);
    if (contractId) {
      const { data: purchase, error: purchaseErr } = await supabaseAdmin
        .from("verified_production_purchases")
        .select("offer_id")
        .eq("user_id", userId)
        .eq("contract_id", contractId)
        .maybeSingle();
      if (purchaseErr) return null;
      return resolveSubscriptionTierFromOfferId(purchase?.offer_id, env);
    }

    const { data: latest, error: latestErr } = await supabaseAdmin
      .from("verified_production_purchases")
      .select("offer_id")
      .eq("user_id", userId)
      .order("verified_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (latestErr) return null;
    return resolveSubscriptionTierFromOfferId(latest?.offer_id, env);
  } catch {
    return null;
  }
}
