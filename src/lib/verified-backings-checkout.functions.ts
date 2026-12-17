import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Intentionally not used by the storefront while the real merchant offer/renewal remain unverified. */
export const startVerifiedBackingsCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { backingsBillingOptions } = await import("./verified-backings-billing.server");
    if (!backingsBillingOptions().canIssue) return { ok: false as const, error: "closed" as const };
    const { data, error } = await context.supabase.auth.getUser();
    if (error) return { ok: false as const, error: "closed" as const };
    const { startBackingsCheckout } = await import("./verified-backings-adapter.server");
    return startBackingsCheckout(context.userId, data.user);
  });
