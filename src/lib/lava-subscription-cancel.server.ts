import { z } from "zod";
import {
  hasActiveSubscription,
  isSubscriptionAutoRenewCancelled,
  type SubscriptionProfile,
} from "./subscription";

const uuidSchema = z.string().uuid();
const emailSchema = z.string().trim().email().max(255);

const MANUAL_NO_CONTRACT_ERROR =
  "Не удалось найти активный контракт автопродления для твоего аккаунта. Отключи автопродление по ссылке «Отменить подписку» в письме с чеком об оплате или напиши в поддержку - мы поможем вручную.";

const MANUAL_FALLBACK_ERROR =
  "Не получилось отключить автопродление автоматически. Ты можешь отменить его по ссылке «Отменить подписку» в письме с чеком об оплате или написать в поддержку - мы отключим вручную.";

const NO_ACTIVE_SUBSCRIPTION_ERROR = "Активная подписка не найдена.";

export type CancelLavaContractResult =
  | { ok: true; alreadyCancelled: boolean; contractId: string }
  | { ok: false; reason: "not_found" | "provider_error" | "network"; status?: number };

export type CancelAutoRenewResult =
  | { ok: true; alreadyCancelled: boolean; expiresAt: string | null }
  | { ok: false; fallback: "manual" | "none"; error: string };

export type CancelSubscriptionProfile = SubscriptionProfile & {
  lava_contract_id: string | null;
};

async function deleteLavaSubscription(
  apiKey: string,
  contractId: string,
  email: string,
  fetcher: typeof fetch,
): Promise<Response | null> {
  const url = new URL("https://gate.lava.top/api/v1/subscriptions");
  url.searchParams.set("contractId", contractId);
  url.searchParams.set("email", email);
  return fetcher(url.href, {
    method: "DELETE",
    headers: { "X-Api-Key": apiKey, Accept: "application/json" },
    signal: AbortSignal.timeout(10000),
  }).catch(() => null);
}

/**
 * Отмена рекуррентной подписки в lava.top:
 * 1) DELETE /api/v1/subscriptions?contractId=...&email=...
 * 2) При 404 проверяем GET /api/v1/invoices/{contractId}:
 *    - если подписка уже CANCELLED - считаем отменой и синхронизируем БД;
 *    - если у продления есть parentInvoice.id - повторяем DELETE по родительскому контракту.
 */
export async function cancelLavaSubscriptionContract(input: {
  apiKey: string;
  contractId: string;
  email: string;
  fetcher?: typeof fetch;
}): Promise<CancelLavaContractResult> {
  const fetcher = input.fetcher ?? fetch;
  const first = await deleteLavaSubscription(input.apiKey, input.contractId, input.email, fetcher);
  if (!first) return { ok: false, reason: "network" };
  if (first.ok) {
    return { ok: true, alreadyCancelled: false, contractId: input.contractId };
  }

  if (first.status === 404) {
    const invRes = await fetcher(`https://gate.lava.top/api/v1/invoices/${input.contractId}`, {
      method: "GET",
      headers: { "X-Api-Key": input.apiKey, Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    }).catch(() => null);

    if (invRes?.ok) {
      const inv = (await invRes.json().catch(() => null)) as {
        subscriptionStatus?: string | null;
        parentInvoice?: { id?: string | null } | null;
      } | null;

      if (inv?.subscriptionStatus === "CANCELLED") {
        return { ok: true, alreadyCancelled: true, contractId: input.contractId };
      }

      const parentId = inv?.parentInvoice?.id ?? null;
      if (parentId && parentId !== input.contractId && uuidSchema.safeParse(parentId).success) {
        const second = await deleteLavaSubscription(input.apiKey, parentId, input.email, fetcher);
        if (!second) return { ok: false, reason: "network" };
        if (second.ok) {
          return { ok: true, alreadyCancelled: false, contractId: parentId };
        }
        return {
          ok: false,
          reason: second.status === 404 ? "not_found" : "provider_error",
          status: second.status,
        };
      }
    }

    return { ok: false, reason: "not_found", status: 404 };
  }

  return { ok: false, reason: "provider_error", status: first.status };
}

export async function cancelUserSubscriptionAutoRenew(
  input: {
    userId: string;
    email: string | null | undefined;
    profile: CancelSubscriptionProfile | null;
  },
  deps: {
    apiKey?: string | undefined;
    now?: number;
    fetcher?: typeof fetch;
    markCancelled: (userId: string, eventAtIso: string) => Promise<boolean>;
    log?: (message: string) => void;
  },
): Promise<CancelAutoRenewResult> {
  const now = deps.now ?? Date.now();
  const log = deps.log ?? console.error;
  const profile = input.profile;

  if (!hasActiveSubscription(profile, now)) {
    return { ok: false, fallback: "none", error: NO_ACTIVE_SUBSCRIPTION_ERROR };
  }

  if (isSubscriptionAutoRenewCancelled(profile, now)) {
    return { ok: true, alreadyCancelled: true, expiresAt: profile!.subscription_expires_at };
  }

  const email = input.email?.trim() ?? "";
  if (!emailSchema.safeParse(email).success) {
    return { ok: false, fallback: "manual", error: MANUAL_FALLBACK_ERROR };
  }

  const apiKey = deps.apiKey;
  if (!apiKey) {
    return { ok: false, fallback: "manual", error: MANUAL_FALLBACK_ERROR };
  }

  const contractId = profile?.lava_contract_id ?? null;
  if (!contractId || !uuidSchema.safeParse(contractId).success) {
    return { ok: false, fallback: "manual", error: MANUAL_NO_CONTRACT_ERROR };
  }

  const cancelled = await cancelLavaSubscriptionContract({
    apiKey,
    contractId,
    email,
    ...(deps.fetcher ? { fetcher: deps.fetcher } : {}),
  });

  if (!cancelled.ok) {
    log(`lava.top cancel subscription failed: ${cancelled.reason}${cancelled.status ? ` (${cancelled.status})` : ""}`);
    return { ok: false, fallback: "manual", error: MANUAL_FALLBACK_ERROR };
  }

  const saved = await deps.markCancelled(input.userId, new Date(now).toISOString());
  if (!saved) {
    log("failed to persist cancelled subscription status in profiles");
    return { ok: false, fallback: "manual", error: MANUAL_FALLBACK_ERROR };
  }

  return {
    ok: true,
    alreadyCancelled: cancelled.alreadyCancelled,
    expiresAt: profile!.subscription_expires_at,
  };
}
