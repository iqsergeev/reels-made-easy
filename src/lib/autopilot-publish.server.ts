/**
 * «Публиковать сам» (1.470): готов ли человек к автопубликации автопилотом.
 * Только чтение базы, в Zernio не ходит. Ключ - только свой ключ человека (у админа тоже).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { hasActiveSubscription } from "./subscription";
import { accountCovered } from "./account-addons";
import { autopilotPublishMissing, type AutopilotPublishMissing } from "./autopilot-publish";

export async function loadAutopilotPublishReadiness(admin: SupabaseClient, userId: string): Promise<AutopilotPublishMissing> {
  const [{ data: profile }, { data: features }] = await Promise.all([
    admin.from("profiles").select("subscription_status, subscription_expires_at").eq("user_id", userId).maybeSingle(),
    admin.from("user_features").select("is_admin").eq("user_id", userId).maybeSingle(),
  ]);
  const paid =
    hasActiveSubscription((profile as Parameters<typeof hasActiveSubscription>[0]) ?? null) ||
    (features as { is_admin?: boolean | null } | null)?.is_admin === true;
  const { loadUserZernioKey } = await import("./zernio-key.server");
  const hasKey = paid ? Boolean(await loadUserZernioKey(userId, admin)) : false;
  let accounts = 0;
  let covered = 0;
  if (paid && hasKey) {
    const { loadOwnPublishAccounts } = await import("./social-accounts.server");
    const own = (await loadOwnPublishAccounts(admin, userId)).accounts.filter(
      (acc) => (acc.platform === "instagram" || acc.platform === "tiktok") && acc.autopilot,
    );
    accounts = own.length;
    if (own.length) {
      const primaryOf = (network: "instagram" | "tiktok") => own.find((acc) => acc.platform === network && acc.primary)?.id ?? null;
      const { loadPublishAccess } = await import("./account-addons.server");
      const access = await loadPublishAccess(
        admin,
        userId,
        { instagram: primaryOf("instagram"), tiktok: primaryOf("tiktok") },
        undefined,
        own.map((acc) => acc.id),
      );
      covered = own.filter((acc) => accountCovered(access, acc.id)).length;
    }
  }
  return autopilotPublishMissing({ paid, hasKey, accounts, coveredAccounts: covered });
}
