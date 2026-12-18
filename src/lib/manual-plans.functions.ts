import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
export const getManualPlans = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const key = process.env["LAVA_API_KEY"],
      product = process.env["LAVA_MANUAL_PRODUCT_ID"];
    if (!key || !product || process.env["LAVA_MANUAL_SALES"] !== "1") return null;
    const { loadLavaOffers } = await import("./lava-offer-info.server");
    const { manualPlanLinks } = await import("./manual-plans.server");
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
    return manualPlanLinks(await loadLavaOffers(key, product), process.env);
  });
