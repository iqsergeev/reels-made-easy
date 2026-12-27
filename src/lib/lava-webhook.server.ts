import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { names as productionOfferNames } from "./manual-plans.server";
import {
  configuredCreditTopupOfferId,
  creditTopupInvoiceMatchesPrice,
  creditTopupPackFromOffer,
  type CreditTopupPackId,
} from "./credit-topups";

const date = z.string().datetime({ offset: true });
const base = z.object({
  contractId: z.string().uuid(),
  // Продление подписки: id первого платежа (по нему находим доплату за аккаунт).
  parentContractId: z.string().uuid().nullable().optional(),
  buyer: z.object({ email: z.string().trim().email().max(255) }),
});
const payment = base.extend({
  eventType: z.enum(["payment.success", "subscription.recurring.payment.success"]),
  status: z.string().max(100),
  timestamp: date,
  // Сумма и валюта оплаты - только для реферальных начислений; на доступ не влияют.
  amount: z.unknown().optional(),
  currency: z.unknown().optional(),
});
const cancellation = base.extend({
  eventType: z.literal("subscription.cancelled"),
  cancelledAt: date,
  willExpireAt: date,
});
const eventSchema = z.union([payment, cancellation]);
const envelope = z.object({ eventType: z.string().max(100).optional(), event_type: z.string().max(100).optional() });
const oneTimeInvoiceSchema = z.object({
  status: z.literal("COMPLETED"),
  buyer: z.object({ email: z.string().email() }),
  product: z.object({ offer: z.string().max(500).nullable().optional() }).partial().nullable().optional(),
  receipt: z.object({
    amount: z.unknown().optional(),
    currency: z.unknown().optional(),
  }).partial().nullable().optional(),
});
const invoiceSchema = z.object({
  status: z.literal("COMPLETED"),
  buyer: z.object({ email: z.string().email() }),
  datetime: date.nullable().optional(),
  subscriptionStatus: z.enum(["ACTIVE", "CANCELLED", "FAILED"]),
  // Для активного первичного инвойса Lava.top не всегда отдаёт subscriptionDetails.expiredAt;
  // в этом случае вычисляем +1 месяц от даты оплаты (fallbackSubscriptionExpiresAt).
  subscriptionDetails: z.object({ expiredAt: date.nullable().optional() }).partial().nullable().optional(),
  // Название оффера: распознаём доплату за аккаунт, оплаченную по прямой ссылке.
  product: z.object({ offer: z.string().max(500).nullable().optional() }).partial().nullable().optional(),
  parentInvoice: z.object({ id: z.string().uuid().nullable().optional() }).partial().nullable().optional(),
  receipt: z.object({
    amount: z.unknown().optional(),
    currency: z.unknown().optional(),
  }).partial().nullable().optional(),
});

/** Старый оффер подписки: вебхук открывает доступ как раньше, без записи новой покупки. */
/** Запасной срок окончания месячной подписки, если Lava.top не прислал subscriptionDetails.expiredAt. */
export function resolveSubscriptionExpiresAt(
  expiredAt: string | null | undefined,
  anchorIso: string,
): string {
  if (expiredAt && !Number.isNaN(Date.parse(expiredAt))) return expiredAt;
  const anchor = new Date(anchorIso);
  const base = Number.isNaN(anchor.getTime()) ? new Date() : anchor;
  const next = new Date(base.getTime());
  next.setUTCMonth(next.getUTCMonth() + 1);
  return next.toISOString();
}

export const LEGACY_SUBSCRIPTION_OFFER = "xReels - подписка";
export const PRODUCTION_OFFER_PRICE_RUB = { backings: 1690, full: 4990 } as const;
export type ProductionTier = keyof typeof PRODUCTION_OFFER_PRICE_RUB;

const offerUuid = (value: string | undefined | null): string | null =>
  value && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value) ? value.toLowerCase() : null;

/** Новый тариф только по точному названию оффера из проверенного счёта. */
export function productionTierFromOffer(offer: string | null | undefined): ProductionTier | null {
  const name = offer?.trim();
  if (name === productionOfferNames.backings) return "backings";
  if (name === productionOfferNames.full) return "full";
  return null;
}

export function configuredProductionOfferId(
  tier: ProductionTier,
  offers: { backings?: string | undefined; full?: string | undefined },
): string | null {
  const backings = offerUuid(offers.backings);
  const full = offerUuid(offers.full);
  if (!backings || !full || backings === full) return null;
  return tier === "backings" ? backings : full;
}

/** Если в счёте есть сумма, она должна совпасть с ценой тарифа. Без суммы опираемся на название оффера. */
export function invoiceMatchesProductionPrice(
  tier: ProductionTier,
  receipt: { amount?: unknown; currency?: unknown } | null | undefined,
): boolean {
  if (receipt?.amount == null || receipt.amount === "") return true;
  const amount = paidAmount(receipt.amount);
  if (amount == null) return false;
  const currency = typeof receipt.currency === "string" ? receipt.currency.trim() : "";
  if (currency && currency.toUpperCase() !== "RUB") return false;
  return Math.round(amount) === PRODUCTION_OFFER_PRICE_RUB[tier];
}

export type SubscriptionUpdate = {
  p_email: string;
  p_status: "active" | "cancelled";
  p_expires_at: string;
  p_event_at: string;
  p_contract_id: string;
};

/**
 * Событие по доплате за аккаунт автопубликации (account_addons, миграция 0039).
 * p_contract_ids - свои id контракта: сначала первый платёж (parentContractId), потом текущий.
 */
export type AddonUpdate = {
  p_email: string;
  p_contract_ids: string[];
  p_status: "active" | "cancelled";
  p_expires_at: string;
  p_event_at: string;
  p_contract_id: string;
  p_currency: string | null;
  /** Оффер доплаты распознан по названию: создать строку, даже если контракт нам неизвестен. */
  p_by_offer: boolean;
};

/** Название оффера совпадает с оффером доплаты (без учёта регистра и пробелов по краям). */
export function isAddonOffer(offer: string | null | undefined, addonOfferName: string | null | undefined): boolean {
  const a = offer?.trim().toLowerCase();
  const b = addonOfferName?.trim().toLowerCase();
  return Boolean(a && b && a === b);
}

/**
 * Успешная оплата подписки (проверена по счёту lava.top) - для начисления блогеру.
 * Начисляются первая оплата (payment.success) и каждое продление подписки (0116).
 */
export type PaidEvent = {
  email: string;
  paymentId: string;
  eventType: "payment.success" | "subscription.recurring.payment.success";
  amount: number;
  currency: string;
  /** Время оплаты из вебхука. */
  paidAt: string;
};

/** Сумма из вебхука: число или строка с числом; иначе null (начисление пропускаем). */
export function paidAmount(raw: unknown): number | null {
  const n = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() ? Number(raw) : NaN;
  return Number.isFinite(n) && n > 0 && n < 10_000_000 ? Math.round(n * 100) / 100 : null;
}

export function paidCurrency(raw: unknown): string {
  return typeof raw === "string" && /^[A-Za-z]{3}$/.test(raw.trim()) ? raw.trim().toUpperCase() : "RUB";
}

export type CreditTopupGrant = {
  email: string;
  invoiceId: string;
  offerId: string | null;
  offerName: string;
  packId: CreditTopupPackId;
  credits: number;
  amountRub: number;
  currency: string;
};

type Dependencies = {
  webhookKey?: string | undefined;
  apiKey?: string | undefined;
  manualTiers?: boolean;
  fetchInvoice: typeof fetch;
  apply: (update: SubscriptionUpdate) => Promise<string | null>;
  /** Канонические id новых офферов: пишем их в verified_production_purchases после выдачи доступа. */
  productionOffers?: { backings?: string | undefined; full?: string | undefined };
  recordPurchase?: ((purchase: {
    email: string;
    contractId: string;
    offerId: string;
    tier: ProductionTier;
  }) => Promise<string | null>) | undefined;
  /**
   * Доплата за аккаунт: ищет событие среди своих контрактов доплат. 'not_addon' - это не доплата,
   * событие идёт в основную подписку. Доплата никогда не трогает profiles.subscription_*;
   * блогеру с доплаты ничего не начисляется (только первая оплата подписки).
   */
  applyAddon?: ((update: AddonUpdate) => Promise<string | null>) | undefined;
  /** Название оффера доплаты из app_settings.account_addon. */
  addonOfferName?: string | null | undefined;
  /**
   * Вызывается только после успешной обработки оплаты (доступ уже выдан).
   * Ошибка здесь не меняет ответ вебхука и логику оплаты - только пишется в лог.
   */
  onPaid?: ((event: PaidEvent) => Promise<unknown>) | undefined;
  /** Env с offerId пакетов докупки кредитов (LAVA_CREDITS_*_OFFER_ID). */
  creditTopupOffers?: Record<string, string | undefined>;
  /** Идемпотентное зачисление разового пакета кредитов (RPC grant_lava_credit_topup). */
  applyCreditTopup?: ((grant: CreditTopupGrant) => Promise<number | null>) | undefined;
  /** Привязка contractId / parentContractId к почте аккаунта регистрации (независимо от почты в платёжке). */
  resolveAccountEmail?: ((contractIds: string[]) => Promise<string | null>) | undefined;
};

export async function handleLavaWebhook(request: Request, deps: Dependencies): Promise<Response> {
  if (!deps.webhookKey) return new Response("Webhook not configured", { status: 503 });
  const supplied = request.headers.get("X-Api-Key") ?? "";
  const expectedBytes = new TextEncoder().encode(deps.webhookKey);
  const suppliedBytes = new TextEncoder().encode(supplied);
  if (expectedBytes.length !== suppliedBytes.length || !timingSafeEqual(expectedBytes, suppliedBytes)) {
    return new Response("Unauthorized", { status: 401 });
  }
  if (Number(request.headers.get("content-length")) > 16384) return new Response("Too large", { status: 413 });
  const text = await request.text();
  if (new TextEncoder().encode(text).length > 16384) return new Response("Too large", { status: 413 });
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return new Response("Invalid JSON", { status: 400 }); }
  const type = envelope.safeParse(raw);
  if (!type.success) return new Response("Invalid event", { status: 400 });
  const name = type.data.eventType ?? type.data.event_type;
  if (!name) return new Response("Missing event type", { status: 400 });
  if (!["payment.success", "subscription.recurring.payment.success", "subscription.cancelled"].includes(name)) {
    return new Response("Ignored", { status: 200 });
  }
  const parsed = eventSchema.safeParse(raw);
  if (!parsed.success) return new Response("Invalid event", { status: 400 });
  const event = parsed.data;
  let update: SubscriptionUpdate;
  let paid: PaidEvent | null = null;
  let addon: AddonUpdate | null = null;
  let productionTier: ProductionTier | null = null;
  let productionOfferId: string | null = null;
  const resolveTargetEmail = async (extraContractIds: Array<string | null | undefined> = []): Promise<string> => {
    if (!deps.resolveAccountEmail) return event.buyer.email;
    const ids = uniqueIds([event.contractId, event.parentContractId, ...extraContractIds]);
    if (ids.length === 0) return event.buyer.email;
    try {
      const bound = await deps.resolveAccountEmail(ids);
      const trimmed = bound?.trim();
      if (trimmed) return trimmed;
    } catch {
      // Фолбэк на почту плательщика из вебхука.
    }
    return event.buyer.email;
  };

  if (event.eventType === "subscription.cancelled") {
    const accountEmail = await resolveTargetEmail();
    addon = {
      p_email: accountEmail,
      p_contract_ids: uniqueIds([event.parentContractId, event.contractId]),
      p_status: "cancelled",
      p_expires_at: event.willExpireAt,
      p_event_at: event.cancelledAt,
      p_contract_id: event.contractId,
      p_currency: null,
      p_by_offer: false,
    };
    update = {
      p_email: accountEmail, p_status: "cancelled", p_expires_at: event.willExpireAt,
      p_event_at: event.cancelledAt, p_contract_id: event.contractId,
    };
  } else {
    // One-time purchases must never unlock the monthly cabinet subscription.
    if (event.status !== "subscription-active") {
      if (event.eventType === "payment.success" && event.status.toLowerCase() === "completed" && deps.applyCreditTopup) {
        if (!deps.apiKey) return new Response("Payment verification unavailable", { status: 503 });
        const response = await deps.fetchInvoice(`https://gate.lava.top/api/v1/invoices/${event.contractId}`, {
          headers: { "X-Api-Key": deps.apiKey, Accept: "application/json" },
          signal: AbortSignal.timeout(5000),
        });
        if (!response.ok) return new Response("Invoice verification failed", { status: 502 });
        const oneTime = oneTimeInvoiceSchema.safeParse(await response.json());
        if (!oneTime.success || oneTime.data.buyer.email.toLowerCase() !== event.buyer.email.toLowerCase()) {
          return new Response("Invoice mismatch", { status: 422 });
        }
        const offerName = oneTime.data.product?.offer;
        const pack = creditTopupPackFromOffer(offerName);
        if (!pack) return new Response("Ignored", { status: 200 });
        if (!creditTopupInvoiceMatchesPrice(pack, oneTime.data.receipt)) {
          return new Response("Manual review", { status: 200 });
        }
        const accountEmail = await resolveTargetEmail();
        const grantedBalance = await deps.applyCreditTopup({
          email: accountEmail,
          invoiceId: event.contractId,
          offerId: configuredCreditTopupOfferId(pack.id, deps.creditTopupOffers ?? {}),
          offerName: offerName?.trim() || pack.offerName,
          packId: pack.id,
          credits: pack.credits,
          amountRub: paidAmount(oneTime.data.receipt?.amount) ?? pack.priceRub,
          currency: paidCurrency(oneTime.data.receipt?.currency),
        });
        if (grantedBalance === null) return new Response("Account not found", { status: 409 });
        return new Response("OK", { status: 200 });
      }
      return new Response("Ignored", { status: 200 });
    }
    if (!deps.apiKey) return new Response("Payment verification unavailable", { status: 503 });
    const response = await deps.fetchInvoice(`https://gate.lava.top/api/v1/invoices/${event.contractId}`, {
      headers: { "X-Api-Key": deps.apiKey, Accept: "application/json" },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return new Response("Invoice verification failed", { status: 502 });
    const invoice = invoiceSchema.safeParse(await response.json());
    if (!invoice.success || invoice.data.buyer.email.toLowerCase() !== event.buyer.email.toLowerCase()) {
      return new Response("Invoice mismatch", { status: 422 });
    }
    const offerName = invoice.data.product?.offer;
    productionTier = productionTierFromOffer(offerName);
    // Неизвестные офферы по-прежнему не открывают доступ автоматически.
    if (deps.manualTiers && offerName?.trim() !== LEGACY_SUBSCRIPTION_OFFER &&
        !isAddonOffer(offerName, deps.addonOfferName) && !productionTier) {
      return new Response("Manual review", {status:200});
    }
    if (productionTier) {
      if (!invoiceMatchesProductionPrice(productionTier, invoice.data.receipt)) {
        return new Response("Manual review", {status:200});
      }
      productionOfferId = configuredProductionOfferId(productionTier, deps.productionOffers ?? {});
      if (!productionOfferId || !deps.recordPurchase) {
        return new Response("Offer verification unavailable", { status: 503 });
      }
    }
    const accountEmail = await resolveTargetEmail([invoice.data.parentInvoice?.id]);
    const expiresAt = resolveSubscriptionExpiresAt(
      invoice.data.subscriptionDetails?.expiredAt,
      invoice.data.datetime ?? event.timestamp,
    );
    update = {
      p_email: accountEmail,
      p_status: invoice.data.subscriptionStatus === "ACTIVE" ? "active" : "cancelled",
      p_expires_at: expiresAt,
      p_event_at: event.timestamp, p_contract_id: event.contractId,
    };
    addon = {
      p_email: accountEmail,
      p_contract_ids: uniqueIds([invoice.data.parentInvoice?.id, event.parentContractId, event.contractId]),
      p_status: update.p_status,
      p_expires_at: update.p_expires_at,
      p_event_at: update.p_event_at,
      p_contract_id: event.contractId,
      p_currency: typeof event.currency === "undefined" ? null : paidCurrency(event.currency),
      p_by_offer: isAddonOffer(invoice.data.product?.offer, deps.addonOfferName),
    };
    const amount = paidAmount(event.amount) ?? paidAmount(invoice.data.receipt?.amount);
    const currency = typeof event.currency === "undefined"
      ? paidCurrency(invoice.data.receipt?.currency)
      : paidCurrency(event.currency);
    if (update.p_status === "active" && amount !== null) {
      paid = {
        email: accountEmail, paymentId: event.contractId, eventType: event.eventType,
        amount, currency, paidAt: event.timestamp,
      };
    }
  }
  if (addon) {
    // Сначала доплата за аккаунт: её оплата не должна перезаписать основную подписку.
    if (!deps.applyAddon) {
      if (addon.p_by_offer) return new Response("Addon storage unavailable", { status: 503 });
    } else {
      const addonResult = await deps.applyAddon(addon);
      // Доплата за аккаунт - не первая оплата подписки: блогеру не начисляем.
      if (addonResult !== "not_addon") return addonResponse(addonResult);
      // Оффер доплаты, но хранилища доплат нет - не трогаем подписку, lava.top повторит позже.
      if (addon.p_by_offer) return new Response("Addon storage unavailable", { status: 503 });
    }
  }
  const result = await deps.apply(update);
  // Keep retries available if payment arrived before the buyer registered.
  if (result === "user_not_found") return new Response("Account not found", { status: 409 });
  if (result !== "applied" && result !== "duplicate_or_older") return new Response("Update failed", { status: 500 });
  if (productionTier && productionOfferId && update.p_status === "active" && deps.recordPurchase) {
    const recorded = await deps.recordPurchase({
      email: update.p_email,
      contractId: update.p_contract_id,
      offerId: productionOfferId,
      tier: productionTier,
    });
    if (recorded === "user_not_found" || recorded === "missing_profile") {
      // Повтор старого события после продления: контракт в профиле уже другой.
      if (result === "duplicate_or_older" && recorded === "missing_profile") {
        await rewardReferrer(paid, deps);
        return new Response("OK", { status: 200 });
      }
      return new Response(recorded === "user_not_found" ? "Account not found" : "Update failed", {
        status: recorded === "user_not_found" ? 409 : 500,
      });
    }
    if (recorded !== "applied" && recorded !== "duplicate_or_older") {
      return new Response("Update failed", { status: 500 });
    }
  }
  await rewardReferrer(paid, deps);
  return new Response("OK", { status: 200 });
}

/**
 * Начисление пригласившему после выданного доступа. Идемпотентно по id платежа (contractId):
 * повтор вебхука второй раз не начислит. Ошибка не меняет ответ вебхука.
 */
async function rewardReferrer(paid: PaidEvent | null, deps: Dependencies): Promise<void> {
  if (!paid || !deps.onPaid) return;
  try {
    await deps.onPaid(paid);
  } catch {
    console.error("referral earning failed");
  }
}

function uniqueIds(ids: (string | null | undefined)[]): string[] {
  return [...new Set(ids.filter((id): id is string => Boolean(id)))];
}

function addonResponse(result: string | null): Response {
  if (result === "user_not_found") return new Response("Account not found", { status: 409 });
  if (result === "applied" || result === "duplicate_or_older") return new Response("OK", { status: 200 });
  return new Response("Update failed", { status: 500 });
}
