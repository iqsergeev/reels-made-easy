import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const checkoutSchema = z.object({
  plan: z.enum(["backings", "full"]),
  origin: z.string().url().max(500),
  returnTo: z.enum(["billing", "chat"]).optional(),
  autoRenew: z.boolean().optional(),
});

export const getManualPlans = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const key = process.env["LAVA_API_KEY"],
      product = process.env["LAVA_MANUAL_PRODUCT_ID"];
    if (!key || !product || process.env["LAVA_MANUAL_SALES"] !== "1") return null;
    const { loadLavaOffers } = await import("./lava-offer-info.server");
    const { manualPlanAvailability, manualPlanOneTimeOfferId } = await import("./manual-plans.server");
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
    const productOffers = await loadLavaOffers(key, product);
    const oneTimeIds = [
      manualPlanOneTimeOfferId("backings", process.env),
      manualPlanOneTimeOfferId("full", process.env),
    ].filter((id): id is string => Boolean(id));
    const extraOffers = oneTimeIds.length
      ? (
          await Promise.all(
            oneTimeIds.map((id) => loadLavaOffers(key, id).catch(() => [])),
          )
        ).flat()
      : [];
    const seen = new Set(productOffers.map((o) => o.offerId));
    const merged = [...productOffers, ...extraOffers.filter((o) => !seen.has(o.offerId))];
    return manualPlanAvailability(merged, process.env);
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
    const { saveLavaCheckoutBinding } = await import("./lava-binding.server");
    return startManualPlanCheckout(
      {
        plan: data.plan,
        origin: data.origin,
        email,
        expiresAt: profile.subscription_expires_at,
        returnTo: data.returnTo,
        autoRenew: data.autoRenew,
      },
      {
        onInvoiceCreated: async (invoiceId) => {
          if (!email) return;
          await saveLavaCheckoutBinding(admin, {
            invoiceId,
            userId: context.userId,
            accountEmail: email,
            kind: "subscription",
          });
        },
      },
    );
  });

export const cancelSubscriptionAutoRenew = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");
    const { cancelUserSubscriptionAutoRenew } = await import("./lava-subscription-cancel.server");
    const [{ data: userData }, { data: profile, error }, { data: purchases }, { data: addons }] =
      await Promise.all([
        admin.auth.admin.getUserById(context.userId),
        admin
          .from("profiles")
          .select("subscription_status, subscription_expires_at, lava_contract_id")
          .eq("user_id", context.userId)
          .maybeSingle(),
        admin
          .from("verified_production_purchases")
          .select("contract_id")
          .eq("user_id", context.userId)
          .eq("provider", "lava")
          .order("verified_at", { ascending: false })
          .limit(5),
        admin
          .from("account_addons")
          .select("lava_contract_id, last_contract_id")
          .eq("user_id", context.userId),
      ]);
    if (error || !profile) {
      return {
        ok: false as const,
        fallback: "manual" as const,
        error:
          "Не получилось загрузить данные подписки. Попробуй обновить страницу или отмени автопродление по ссылке в письме с чеком.",
      };
    }

    const fallbackContractIds = (purchases ?? [])
      .map((row) => row.contract_id)
      .filter((id): id is string => Boolean(id));
    const excludeContractIds = (addons ?? [])
      .flatMap((row) => [row.lava_contract_id, row.last_contract_id])
      .filter((id): id is string => Boolean(id));

    return cancelUserSubscriptionAutoRenew(
      {
        userId: context.userId,
        email: userData.user?.email?.trim() ?? null,
        profile,
        fallbackContractIds,
        excludeContractIds,
      },
      {
        apiKey: process.env["LAVA_API_KEY"],
        markCancelled: async (userId, eventAtIso) => {
          const { error: updErr } = await admin
            .from("profiles")
            .update({
              subscription_status: "cancelled",
              lava_event_at: eventAtIso,
            })
            .eq("user_id", userId);
          return !updErr;
        },
      },
    );
  });
