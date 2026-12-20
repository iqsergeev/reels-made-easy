import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const checkoutSchema = z.object({
  plan: z.enum(["backings", "full"]),
  origin: z.string().url().max(500),
  returnTo: z.enum(["billing", "chat"]).optional(),
});

export const getManualPlans = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const key = process.env["LAVA_API_KEY"],
      product = process.env["LAVA_MANUAL_PRODUCT_ID"];
    if (!key || !product || process.env["LAVA_MANUAL_SALES"] !== "1") return null;
    const { loadLavaOffers } = await import("./lava-offer-info.server");
    const { manualPlanAvailability } = await import("./manual-plans.server");
    const { data, error } = await context.supabase
      .from("profiles")
      .select("subscription_expires_at")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (
      error ||
      !data ||
      (data.subscription_expires_at && Date.parse(data.subscription_expires_at) > Date.now())
    )
      return null;
    return manualPlanAvailability(await loadLavaOffers(key, product), process.env);
  });

export const createManualPlanInvoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => checkoutSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");
    const { startManualPlanCheckout } = await import("./manual-plans.server");
    const { data: userData } = await admin.auth.admin.getUserById(context.userId);
    const email = userData.user?.email?.trim() ?? null;
    const { data: profile, error } = await context.supabase
      .from("profiles")
      .select("subscription_expires_at")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (error || !profile) return { ok: false as const, error: "Оплата временно недоступна" };
    return startManualPlanCheckout({
      plan: data.plan,
      origin: data.origin,
      email,
      expiresAt: profile.subscription_expires_at,
      returnTo: data.returnTo,
    });
  });
