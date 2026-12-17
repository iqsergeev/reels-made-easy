import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** State-changing route: explicit confirmation of the Russian monthly terms is required. */
export const startVerifiedBackingsCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    locale: z.literal("ru"),
    recurringConsent: z.literal("basic-rub-1690-monthly-v1"),
  }).strict().parse(input))
  .handler(async ({ context }) => {
    const { backingsBillingOptions } = await import("./verified-backings-billing.server");
    if (!backingsBillingOptions().canIssue) return { ok: false as const, error: "closed" as const };
    const { data, error } = await context.supabase.auth.getUser();
    if (error) return { ok: false as const, error: "closed" as const };
    const { startBackingsCheckout } = await import("./verified-backings-adapter.server");
    return startBackingsCheckout(context.userId, data.user);
  });


/** Authenticated, per-account, read-only Basic checkout hint: no invoice, URL or secret is returned. */
export const getVerifiedBackingsCheckoutAvailability = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ locale: z.literal("ru") }).strict().parse(input))
  .handler(async ({ context }) => {
    const { setResponseHeader } = await import("@tanstack/react-start/server");
    setResponseHeader("Cache-Control", "private, no-store");
    const { backingsBillingOptions, backingsCheckoutClosed, readBackingsCheckoutAvailability } =
      await import("./verified-backings-billing.server");
    if (!backingsBillingOptions().canIssue) return backingsCheckoutClosed();
    const { data, error } = await context.supabase.auth.getUser();
    if (error) return backingsCheckoutClosed();
    const { loadLavaOffers } = await import("./lava-offer-info.server");
    return readBackingsCheckoutAvailability(context.userId, data.user, process.env, {
      // Use the authenticated caller's existing RLS permissions; no admin client.
      isEligible: async (userId) => {
        const { data: profile, error } = await context.supabase.from("profiles")
          .select("subscription_expires_at").eq("user_id", userId).maybeSingle();
        if (error || !profile) return false;
        const expiry = profile.subscription_expires_at;
        return expiry == null || Date.parse(expiry) <= Date.now();
      },
      loadOffers: loadLavaOffers,
    });
  });
