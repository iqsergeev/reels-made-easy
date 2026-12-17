import { timingSafeEqual } from "node:crypto";
import { z } from "zod";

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
const invoiceSchema = z.object({
  status: z.literal("COMPLETED"),
  buyer: z.object({ email: z.string().email() }),
  subscriptionStatus: z.enum(["ACTIVE", "CANCELLED", "FAILED"]),
  subscriptionDetails: z.object({ expiredAt: date }),
  // Название оффера: распознаём доплату за аккаунт, оплаченную по прямой ссылке.
  product: z.object({ offer: z.string().max(500).nullable().optional() }).partial().nullable().optional(),
  parentInvoice: z.object({ id: z.string().uuid().nullable().optional() }).partial().nullable().optional(),
});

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
 * Начисляется только первая оплата (payment.success); продления отсекает база.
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

type Dependencies = {
  webhookKey?: string | undefined;
  apiKey?: string | undefined;
  fetchInvoice: typeof fetch;
  /** Optional new checkout router: run only after secret and bounded envelope verification. */
  reconcileVerified?: ((raw: unknown, eventType: string) => Promise<Response | null>) | undefined;
  apply: (update: SubscriptionUpdate) => Promise<string | null>;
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
  if (type.data.eventType && type.data.event_type && type.data.eventType !== type.data.event_type)
    return new Response("Conflicting event type", { status: 400 });
  const handled = await deps.reconcileVerified?.(raw, name);
  if (handled) return handled;
  if (!["payment.success", "subscription.recurring.payment.success", "subscription.cancelled"].includes(name)) {
    return new Response("Ignored", { status: 200 });
  }
  const parsed = eventSchema.safeParse(raw);
  if (!parsed.success) return new Response("Invalid event", { status: 400 });
  const event = parsed.data;
  let update: SubscriptionUpdate;
  let paid: PaidEvent | null = null;
  let addon: AddonUpdate | null = null;
  if (event.eventType === "subscription.cancelled") {
    addon = {
      p_email: event.buyer.email,
      p_contract_ids: uniqueIds([event.parentContractId, event.contractId]),
      p_status: "cancelled",
      p_expires_at: event.willExpireAt,
      p_event_at: event.cancelledAt,
      p_contract_id: event.contractId,
      p_currency: null,
      p_by_offer: false,
    };
    update = {
      p_email: event.buyer.email, p_status: "cancelled", p_expires_at: event.willExpireAt,
      p_event_at: event.cancelledAt, p_contract_id: event.contractId,
    };
  } else {
    // One-time purchases must never unlock the monthly cabinet subscription.
    if (event.status !== "subscription-active") return new Response("Ignored", { status: 200 });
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
    update = {
      p_email: event.buyer.email,
      p_status: invoice.data.subscriptionStatus === "ACTIVE" ? "active" : "cancelled",
      p_expires_at: invoice.data.subscriptionDetails.expiredAt,
      p_event_at: event.timestamp, p_contract_id: event.contractId,
    };
    addon = {
      p_email: event.buyer.email,
      p_contract_ids: uniqueIds([invoice.data.parentInvoice?.id, event.parentContractId, event.contractId]),
      p_status: update.p_status,
      p_expires_at: update.p_expires_at,
      p_event_at: update.p_event_at,
      p_contract_id: event.contractId,
      p_currency: typeof event.currency === "undefined" ? null : paidCurrency(event.currency),
      p_by_offer: isAddonOffer(invoice.data.product?.offer, deps.addonOfferName),
    };
    const amount = paidAmount(event.amount);
    if (update.p_status === "active" && amount !== null) {
      paid = {
        email: event.buyer.email, paymentId: event.contractId, eventType: event.eventType,
        amount, currency: paidCurrency(event.currency), paidAt: event.timestamp,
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
