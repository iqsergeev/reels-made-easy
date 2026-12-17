import { loadLavaOffers } from "./lava-offer-info.server";
import {
  backingsBillingOptions, exactBackingsOffer, openVerifiedBackingsCheckout, reconcileVerifiedBackingsWebhook,
  requestBackingsCheckout,
} from "./verified-backings-billing.server";

/** Called through auth middleware. No caller-supplied email or financial inputs. */
export async function startBackingsCheckout(userId: string, authUser: { id: string; email?: string | undefined; email_confirmed_at?: string | undefined } | null) {
  if (authUser?.id !== userId || !authUser.email || !authUser.email_confirmed_at) return { ok: false as const, error: "closed" as const };
  const options = backingsBillingOptions();
  const apiKey = process.env["LAVA_API_KEY"];
  if (!options.canIssue || !options.offerId || !apiKey || !process.env["LAVA_WEBHOOK_KEY"]) return { ok: false as const, error: "closed" as const };
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const offerId = options.offerId;
  return openVerifiedBackingsCheckout({ id: userId, email: authUser.email, emailConfirmed: true }, {
    getOffer: async () => exactBackingsOffer(await loadLavaOffers(apiKey, offerId), options),
    reserve: async ({ id, userId, email, offer }) => {
      const { data, error } = await db.rpc("reserve_verified_backings_checkout", {
        p_id: id, p_user_id: userId, p_email: email, p_product_id: offer.productId,
        p_offer_id: offer.offerId, p_product_name: offer.productName, p_offer_name: offer.offerName,
      });
      return error ? null : data;
    },
    previous: async (userId, email, offerId) => {
      const { data, error } = await db.from("verified_backings_checkouts").select("payment_url")
        .eq("user_id", userId).eq("buyer_email", email).eq("product_id", options.productId!)
        .eq("offer_id", offerId).eq("state", "issued").maybeSingle();
      return error ? null : data?.payment_url ?? null;
    },
    createContract: (offer, email) => requestBackingsCheckout(offer, email, apiKey),
    bind: async (id, userId, { contractId, paymentUrl }) => {
      const { data, error } = await db.from("verified_backings_checkouts")
        .update({ root_contract_id: contractId, payment_url: paymentUrl, state: "issued" })
        .eq("id", id).eq("user_id", userId).eq("state", "creating")
        .is("root_contract_id", null).select("id").maybeSingle();
      return !error && data?.id === id;
    },
  });
}

export function backingsWebhookRouter() {
  const options = backingsBillingOptions();
  if (!options.requested && !options.productId) return undefined;
  return async (raw: unknown, eventType: string) => {
    const apiKey = process.env["LAVA_API_KEY"];
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    return reconcileVerifiedBackingsWebhook(raw, eventType, {
      options,
      byContract: async (contractId) => {
        const { data: row, error } = await db.from("verified_backings_checkouts")
          .select("id,user_id,buyer_email,root_contract_id,product_id,offer_id,product_name,offer_name")
          .eq("root_contract_id", contractId).maybeSingle();
        if (error) throw new Error("Could not resolve bound checkout");
        return row?.root_contract_id ? {
          id: row.id, userId: row.user_id, email: row.buyer_email, rootContractId: row.root_contract_id,
          productId: row.product_id, offerId: row.offer_id, productName: row.product_name, offerName: row.offer_name,
        } : null;
      },
      legacyByRoot: async (rootId) => {
        const { data, error } = await db.from("verified_legacy_lava_roots")
          .select("product_id,offer_id,buyer_email")
          .eq("root_contract_id", rootId).maybeSingle();
        if (error) throw new Error("Could not resolve verified legacy Lava root");
        return data ? { productId: data.product_id, offerId: data.offer_id, email: data.buyer_email } : null;
      },
      lookupInvoice: async (contractId) => {
        if (!apiKey) return null;
        const response = await fetch("https://gate.lava.top/api/v2/invoices/" + contractId, {
          headers: { "X-Api-Key": apiKey, Accept: "application/json" },
          redirect: "error",
          signal: AbortSignal.timeout(6000),
        });
        return response.ok ? await response.json() : null;
      },
      apply: async (event) => {
        const { data, error } = await db.rpc("apply_verified_backings_event", {
          p_checkout_id: event.checkoutId, p_contract_id: event.contractId, p_event_kind: event.kind,
          p_event_at: event.eventAt, p_expires_at: event.expiresAt,
        });
        if (error) throw new Error("Could not settle bound checkout");
        return data;
      },
    });
  };
}
