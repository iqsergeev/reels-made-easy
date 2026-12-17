import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { accountAccess, unassignedAddon, type AddonRow } from "./account-addons";
import { getPayMethod } from "./lava-methods";
import type { PublishNetwork } from "./publish-targets";

const inputSchema = z.object({
  platform: z.enum(["instagram", "tiktok", "facebook"]),
  currency: z.enum(["RUB", "USD"]).default("RUB"),
  origin: z.string().url().max(500),
  /** Не основной аккаунт сети (0046). Без него - основной. */
  accountId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/).optional(),
});

type AddonRowWithId = AddonRow & { id: string };

/**
 * «Оплатить автопубликацию - 600 ₽/мес» для одного подключённого аккаунта.
 * Создаёт счёт lava.top на оффер доплаты (своя подписка на каждый аккаунт) и запоминает
 * id контракта: по нему вебхук отличит доплату от основной подписки 1 590 ₽.
 */
export const startAddonCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => inputSchema.parse(d))
  .handler(async ({ data, context }) => {
    if (process.env["XREELS_BILLING_V2_RELEASE_MODE"] === "sandbox") {
      const { resolveAppBillingRelease } = await import("./billing-v2-release.server");
      const decision = await resolveAppBillingRelease({ userId: context.userId });
      if (decision.kind !== "legacy")
        return { ok: false as const, error: "Оплата временно недоступна" };
    }
    const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");
    const { loadAddonConfig, loadAddonRows, isAddonOwner } =
      await import("./account-addons.server");
    const config = await loadAddonConfig(admin);
    if (!config.offerId) return { ok: false as const, error: "Оплата скоро откроется" };

    const { data: profile } = await admin
      .from("profiles")
      .select("zernio_account_id, zernio_tiktok_account_id, zernio_facebook_account_id")
      .eq("user_id", context.userId)
      .maybeSingle();
    const ids: Record<PublishNetwork, string | null> = {
      instagram: profile?.zernio_account_id ?? null,
      tiktok: profile?.zernio_tiktok_account_id ?? null,
      facebook: profile?.zernio_facebook_account_id ?? null,
    };
    let accountId = ids[data.platform];
    if (data.accountId && data.platform !== "facebook") {
      const { ownAccount } = await import("./social-accounts.server");
      const own = await ownAccount(admin as unknown as SupabaseClient, context.userId, data.accountId);
      accountId = own && own.platform === data.platform ? own.id : null;
    }
    if (!accountId) return { ok: false as const, error: "Сначала подключи аккаунт" };

    const rows = (await loadAddonRows(admin, context.userId)) as AddonRowWithId[] | null;
    if (rows === null) return { ok: false as const, error: "Оплата временно недоступна" };
    const isOwner = await isAddonOwner(admin, context.userId);
    const access = accountAccess({
      config: { ...config, enforce: true },
      isOwner,
      rows,
      accountId,
    });
    if (access.covered && (access.reason === "paid" || access.reason === "owner"))
      return { ok: true as const, already: true as const };

    // Оплатили по прямой ссылке (строка без аккаунта) - привязываем к этому аккаунту без новой оплаты.
    const free = unassignedAddon(rows);
    if (free) {
      const { error } = await admin
        .from("account_addons")
        .update({
          platform: data.platform,
          zernio_account_id: accountId,
          updated_at: new Date().toISOString(),
        })
        .eq("id", free.id)
        .is("zernio_account_id", null);
      if (error)
        return { ok: false as const, error: "Не получилось привязать оплату, попробуй ещё раз" };
      return { ok: true as const, assigned: true as const };
    }

    const apiKey = process.env["LAVA_API_KEY"];
    if (!apiKey) return { ok: false as const, error: "Оплата временно недоступна" };
    const { data: userData } = await admin.auth.admin.getUserById(context.userId);
    const email = userData.user?.email?.trim();
    if (!email)
      return {
        ok: false as const,
        error: "Не видим почту аккаунта. Обнови страницу и попробуй ещё раз.",
      };

    const origin = new URL(data.origin).origin;
    const method = getPayMethod(data.currency === "USD" ? "card_foreign" : "card_ru");
    const res = await fetch("https://gate.lava.top/api/v3/invoice", {
      method: "POST",
      headers: {
        "X-Api-Key": apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        email,
        offerId: config.offerId,
        ...method.lava,
        periodicity: "MONTHLY",
        buyerLanguage: data.currency === "USD" ? "EN" : "RU",
        fullName: email.split("@")[0] || "Клиент",
        ...(origin.startsWith("https://")
          ? {
              successful_return_url: `${origin}/cabinet?addon=success`,
              failure_return_url: `${origin}/cabinet?addon=failed`,
              cancel_return_url: `${origin}/cabinet`,
            }
          : {}),
      }),
      signal: AbortSignal.timeout(10000),
    }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as {
      id?: string;
      paymentUrl?: string | null;
      error?: string;
    } | null;
    if (!res?.ok || !body?.paymentUrl || !body.id) {
      console.error("lava.top addon invoice error", res?.status ?? "network");
      if (body?.error?.toLowerCase().includes("email")) {
        return {
          ok: false as const,
          error: "С этой почтой оплатить нельзя. Напиши нам в поддержку.",
        };
      }
      return { ok: false as const, error: "Не удалось создать оплату, попробуй ещё раз" };
    }
    const { error: insertError } = await admin.from("account_addons").insert({
      user_id: context.userId,
      platform: data.platform,
      zernio_account_id: accountId,
      source: "lava",
      status: "pending",
      lava_contract_id: body.id,
      last_contract_id: body.id,
      currency: data.currency,
    });
    if (insertError) {
      console.error("addon checkout save failed", insertError.message);
      return { ok: false as const, error: "Не удалось создать оплату, попробуй ещё раз" };
    }
    return { ok: true as const, paymentUrl: body.paymentUrl };
  });
