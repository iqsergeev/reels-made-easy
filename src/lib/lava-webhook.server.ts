import { timingSafeEqual } from "node:crypto";
import { z } from "zod";

const date = z.string().datetime({ offset: true });
const base = z.object({
  contractId: z.string().uuid(),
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
});

export type SubscriptionUpdate = {
  p_email: string;
  p_status: "active" | "cancelled";
  p_expires_at: string;
  p_event_at: string;
  p_contract_id: string;
};

/** Успешная оплата подписки - для начисления пригласившему (50%). */
export type PaidEvent = {
  email: string;
  paymentId: string;
  eventType: "payment.success" | "subscription.recurring.payment.success";
  amount: number;
  currency: string;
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
  apply: (update: SubscriptionUpdate) => Promise<string | null>;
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
  if (!["payment.success", "subscription.recurring.payment.success", "subscription.cancelled"].includes(name)) {
    return new Response("Ignored", { status: 200 });
  }
  const parsed = eventSchema.safeParse(raw);
  if (!parsed.success) return new Response("Invalid event", { status: 400 });
  const event = parsed.data;
  let update: SubscriptionUpdate;
  let paid: PaidEvent | null = null;
  if (event.eventType === "subscription.cancelled") {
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
    const amount = paidAmount(event.amount);
    if (update.p_status === "active" && amount !== null) {
      paid = {
        email: event.buyer.email, paymentId: event.contractId, eventType: event.eventType,
        amount, currency: paidCurrency(event.currency),
      };
    }
  }
  const result = await deps.apply(update);
  // Keep retries available if payment arrived before the buyer registered.
  if (result === "user_not_found") return new Response("Account not found", { status: 409 });
  if (result !== "applied" && result !== "duplicate_or_older") return new Response("Update failed", { status: 500 });
  if (paid && deps.onPaid) {
    // Начисление идемпотентно по id платежа (contractId), повтор вебхука второй раз не начислит.
    try {
      await deps.onPaid(paid);
    } catch {
      console.error("referral earning failed");
    }
  }
  return new Response("OK", { status: 200 });
}