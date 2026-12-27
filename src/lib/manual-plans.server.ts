import { z } from "zod";
import { createLavaInvoiceRequest } from "./lava-invoice.server";
import type { LavaOfferInfo } from "./lava-offer-info.server";

export const names = { backings: "xReels - Базовый", full: "xReels - Полный доступ" };
export type ManualPlan = keyof typeof names;
export const MANUAL_PLAN_PRICE_RUB = { backings: 1690, full: 4990 } as const;

const UNAVAILABLE = "Оплата временно недоступна";
const FAILED = "Не удалось создать оплату, попробуй ещё раз";
const NO_EMAIL = "Не видим почту аккаунта. Обнови страницу и попробуй ещё раз.";
const ALREADY_ACTIVE = "Подписка уже активна";

export type ManualPlanAvailability = {
  backings: boolean;
  full: boolean;
  oneTime?: { backings: boolean; full: boolean };
};

export function paymentReturnOrigin(origin: string): string | null {
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  const host = url.hostname.toLowerCase();
  if (host === "xreels.fun" || host.endsWith(".xreels.fun") || host === "www.xreels.one") {
    return "https://xreels.one";
  }
  return url.origin;
}

export function manualPlanOfferId(
  plan: ManualPlan,
  env: Record<string, string | undefined>,
): string | null {
  const basic = env["LAVA_BACKINGS_OFFER_ID"];
  const full = env["LAVA_FULL_OFFER_ID"];
  if (basic === full) return null;
  const id = plan === "backings" ? basic : full;
  return z.string().uuid().safeParse(id).success ? id! : null;
}

/**
 * Опциональные офферы разовой оплаты (ONE_TIME) на 30 дней без автопродления.
 * Как только разовые офферы будут созданы в Lava.top и прописаны в env,
 * чекбокс «Автопродление каждый месяц» на экране подписки включится автоматически.
 */
export function manualPlanOneTimeOfferId(
  plan: ManualPlan,
  env: Record<string, string | undefined>,
): string | null {
  const basic = env["LAVA_OFFER_BACKINGS_ONETIME"];
  const full = env["LAVA_OFFER_FULL_ONETIME"];
  if (basic && full && basic === full) return null;
  const recurringBasic = env["LAVA_BACKINGS_OFFER_ID"];
  const recurringFull = env["LAVA_FULL_OFFER_ID"];
  const id = plan === "backings" ? basic : full;
  if (!id || id === recurringBasic || id === recurringFull) return null;
  return z.string().uuid().safeParse(id).success ? id : null;
}

function offerReady(
  items: LavaOfferInfo[],
  product: string,
  plan: ManualPlan,
  id: string | undefined,
  amount: number,
) {
  const matches = items.filter(
    (o) =>
      o.productId === product &&
      o.offerId === id &&
      o.productType === "SUBSCRIPTION" &&
      o.offerName?.trim() === names[plan],
  );
  const prices = matches[0]?.prices.filter((p) => p.currency === "RUB");
  return (
    matches.length === 1 &&
    prices?.length === 1 &&
    prices[0]?.periodicity === "MONTHLY" &&
    prices[0].amount === amount
  );
}

function oneTimeOfferReady(
  items: LavaOfferInfo[],
  id: string | null,
  amount: number,
): boolean {
  if (!id) return false;
  const matches = items.filter((o) => o.offerId === id);
  const prices = matches[0]?.prices.filter((p) => p.currency === "RUB");
  return (
    matches.length === 1 &&
    prices?.length === 1 &&
    prices[0]?.periodicity === "ONE_TIME" &&
    prices[0].amount === amount
  );
}

/** Какие планы можно продавать: оффер, цена и месячная подписка совпали с каталогом. */
export function manualPlanAvailability(
  items: LavaOfferInfo[],
  env: Record<string, string | undefined>,
): ManualPlanAvailability | null {
  const product = env["LAVA_MANUAL_PRODUCT_ID"];
  const basic = env["LAVA_BACKINGS_OFFER_ID"],
    full = env["LAVA_FULL_OFFER_ID"];
  if (
    env["LAVA_MANUAL_SALES"] !== "1" ||
    env["YAPING_ENABLED"] !== "1" ||
    basic === full ||
    ![product, basic, full].every((id) => z.string().uuid().safeParse(id).success)
  )
    return null;
  const oneTimeBasic = manualPlanOneTimeOfferId("backings", env);
  const oneTimeFull = manualPlanOneTimeOfferId("full", env);
  const hasOneTimeEnv = Boolean(oneTimeBasic || oneTimeFull);
  return {
    backings: offerReady(items, product!, "backings", basic, MANUAL_PLAN_PRICE_RUB.backings),
    full: offerReady(items, product!, "full", full, MANUAL_PLAN_PRICE_RUB.full),
    ...(hasOneTimeEnv
      ? {
          oneTime: {
            backings: oneTimeOfferReady(items, oneTimeBasic, MANUAL_PLAN_PRICE_RUB.backings),
            full: oneTimeOfferReady(items, oneTimeFull, MANUAL_PLAN_PRICE_RUB.full),
          },
        }
      : {}),
  };
}

export type ManualPlanReturnTo = "billing" | "chat";

export function invoiceReturnUrls(origin: string, returnTo: ManualPlanReturnTo = "billing") {
  const site = paymentReturnOrigin(origin);
  if (!site) return {};
  if (returnTo === "chat") {
    return {
      successful_return_url: `${site}/cabinet?payment=success`,
      failure_return_url: `${site}/cabinet?payment=failed`,
      cancel_return_url: `${site}/cabinet`,
    };
  }
  return {
    successful_return_url: `${site}/cabinet?section=billing&payment=success`,
    failure_return_url: `${site}/cabinet?section=billing&payment=failed`,
    cancel_return_url: `${site}/cabinet?section=billing`,
  };
}

type CheckoutDeps = {
  env?: Record<string, string | undefined>;
  loadOffers?: (apiKey: string, productOrOfferId: string) => Promise<LavaOfferInfo[]>;
  createInvoice?: typeof createLavaInvoiceRequest;
  onInvoiceCreated?: (invoiceId: string) => Promise<void> | void;
};

export async function startManualPlanCheckout(
  input: {
    plan: ManualPlan;
    origin: string;
    email: string | null | undefined;
    expiresAt: string | null | undefined;
    returnTo?: ManualPlanReturnTo | undefined;
    /** true (по умолчанию) - ежемесячное автопродление; false - разовая оплата (только при наличии ONE_TIME оффера). */
    autoRenew?: boolean | undefined;
  },
  deps: CheckoutDeps = {},
): Promise<{ ok: true; paymentUrl: string } | { ok: false; error: string }> {
  const env = deps.env ?? process.env;
  const apiKey = env["LAVA_API_KEY"];
  const product = env["LAVA_MANUAL_PRODUCT_ID"];
  if (!apiKey || !product || env["LAVA_MANUAL_SALES"] !== "1") return { ok: false, error: UNAVAILABLE };
  const email = input.email?.trim() ?? "";
  if (!z.string().email().max(255).safeParse(email).success) return { ok: false, error: NO_EMAIL };
  if (input.expiresAt && Date.parse(input.expiresAt) > Date.now()) {
    return { ok: false, error: ALREADY_ACTIVE };
  }
  const loadOffers = deps.loadOffers ?? (await import("./lava-offer-info.server")).loadLavaOffers;
  const createInvoice = deps.createInvoice ?? createLavaInvoiceRequest;

  if (input.autoRenew === false) {
    const oneTimeOfferId = manualPlanOneTimeOfferId(input.plan, env);
    if (!oneTimeOfferId) return { ok: false, error: UNAVAILABLE };
    let oneTimeItems: LavaOfferInfo[] = [];
    try {
      oneTimeItems = await loadOffers(apiKey, oneTimeOfferId);
    } catch {
      return { ok: false, error: FAILED };
    }
    if (!oneTimeOfferReady(oneTimeItems, oneTimeOfferId, MANUAL_PLAN_PRICE_RUB[input.plan])) {
      return { ok: false, error: UNAVAILABLE };
    }
    const result = await createInvoice(apiKey, {
      email,
      offerId: oneTimeOfferId,
      currency: "RUB",
      periodicity: "ONE_TIME",
      buyerLanguage: "RU",
      fullName: email.split("@")[0] || "Клиент",
      ...invoiceReturnUrls(input.origin, input.returnTo),
    });
    if (!result.ok || !result.paymentUrl) return { ok: false, error: result.ok ? FAILED : result.error };
    if (result.id && deps.onInvoiceCreated) await deps.onInvoiceCreated(result.id);
    return { ok: true, paymentUrl: result.paymentUrl };
  }

  const offerId = manualPlanOfferId(input.plan, env);
  if (!offerId) return { ok: false, error: UNAVAILABLE };
  let available: ManualPlanAvailability | null = null;
  try {
    available = manualPlanAvailability(await loadOffers(apiKey, product), env);
  } catch {
    return { ok: false, error: FAILED };
  }
  if (!available?.[input.plan]) return { ok: false, error: UNAVAILABLE };
  const result = await createInvoice(apiKey, {
    email,
    offerId,
    currency: "RUB",
    periodicity: "MONTHLY",
    buyerLanguage: "RU",
    fullName: email.split("@")[0] || "Клиент",
    ...invoiceReturnUrls(input.origin, input.returnTo),
  });
  if (!result.ok || !result.paymentUrl) return { ok: false, error: result.ok ? FAILED : result.error };
  if (result.id && deps.onInvoiceCreated) await deps.onInvoiceCreated(result.id);
  return { ok: true, paymentUrl: result.paymentUrl };
}
