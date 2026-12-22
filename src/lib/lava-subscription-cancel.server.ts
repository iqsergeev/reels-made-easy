import { z } from "zod";
import {
  hasActiveSubscription,
  isSubscriptionAutoRenewCancelled,
  type SubscriptionProfile,
} from "./subscription";

const uuidSchema = z.string().uuid();
const emailSchema = z.string().trim().email().max(255);

const MANUAL_FALLBACK_ERROR =
  "Не получилось отключить автопродление автоматически. Ты можешь отменить его по ссылке «Отменить подписку» в письме с чеком об оплате или написать в поддержку - мы отключим вручную.";

const NO_ACTIVE_SUBSCRIPTION_ERROR = "Активная подписка не найдена.";
const DEFAULT_ADDON_OFFER_NAME = "Подключить аккаунт";

export type CancelLavaContractResult =
  | { ok: true; alreadyCancelled: boolean; contractId: string | null }
  | { ok: false; reason: "not_found" | "provider_error" | "network"; status?: number };

export type CancelAutoRenewResult =
  | { ok: true; alreadyCancelled: boolean; expiresAt: string | null }
  | { ok: false; fallback: "manual" | "none"; error: string };

export type CancelSubscriptionProfile = SubscriptionProfile & {
  lava_contract_id: string | null;
};

type LavaInvoiceDetails = {
  subscriptionStatus?: string | null;
  periodicity?: string | null;
  parentInvoice?: { id?: string | null } | null;
  buyer?: { email?: string | null } | null;
};

type LavaSubscriptionItem = {
  id?: string | null;
  subscriptionStatus?: string | null;
  periodicity?: string | null;
  buyer?: { email?: string | null } | null;
  product?: { name?: string | null; offer?: string | null } | null;
};

function isNonRenewingStatus(
  subscriptionStatus: string | null | undefined,
  periodicity?: string | null,
): boolean {
  const s = subscriptionStatus?.trim().toUpperCase() ?? "";
  if (s === "CANCELLED" || s === "CANCELED" || s === "FAILED") return true;
  const p = periodicity?.trim().toUpperCase() ?? "";
  return p === "ONE_TIME";
}

function validEmail(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  return emailSchema.safeParse(trimmed).success ? trimmed : null;
}

function isAddonOfferName(
  offerName: string | null | undefined,
  addonOfferName?: string | null,
): boolean {
  const offer = offerName?.trim().toLowerCase() ?? "";
  if (!offer) return false;
  const target = (addonOfferName?.trim() || DEFAULT_ADDON_OFFER_NAME).toLowerCase();
  return offer === target || offer.includes(target);
}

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

async function fetchLavaInvoice(
  apiKey: string,
  contractId: string,
  fetcher: typeof fetch,
): Promise<LavaInvoiceDetails | null> {
  const res = await fetcher(`https://gate.lava.top/api/v1/invoices/${contractId}`, {
    method: "GET",
    headers: { "X-Api-Key": apiKey, Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  if (!res?.ok) return null;
  return (await res.json().catch(() => null)) as LavaInvoiceDetails | null;
}

async function fetchLavaSubscription(
  apiKey: string,
  contractId: string,
  fetcher: typeof fetch,
): Promise<LavaSubscriptionItem | null> {
  const res = await fetcher(`https://gate.lava.top/api/v1/subscriptions/${contractId}`, {
    method: "GET",
    headers: { "X-Api-Key": apiKey, Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  if (!res?.ok) return null;
  return (await res.json().catch(() => null)) as LavaSubscriptionItem | null;
}

async function cancelByCandidateContract(input: {
  apiKey: string;
  contractId: string;
  email: string;
  fetcher: typeof fetch;
}): Promise<CancelLavaContractResult> {
  const { apiKey, contractId, email, fetcher } = input;
  const first = await deleteLavaSubscription(apiKey, contractId, email, fetcher);
  if (!first) return { ok: false, reason: "network" };
  if (first.ok) {
    return { ok: true, alreadyCancelled: false, contractId };
  }

  if (first.status !== 400 && first.status !== 404) {
    return { ok: false, reason: "provider_error", status: first.status };
  }

  // 400/404: проверяем счёт и саму подписку - возможно, подписка уже отменена,
  // разовая (ONE_TIME), продление с parentInvoice.id или оплачена на другой email.
  const inv = await fetchLavaInvoice(apiKey, contractId, fetcher);
  if (inv) {
    if (isNonRenewingStatus(inv.subscriptionStatus, inv.periodicity)) {
      return { ok: true, alreadyCancelled: true, contractId };
    }
    const parentId = inv.parentInvoice?.id ?? null;
    const targetId =
      parentId && uuidSchema.safeParse(parentId).success ? parentId : contractId;
    const targetEmail = validEmail(inv.buyer?.email) ?? email;

    if (targetId !== contractId || targetEmail.toLowerCase() !== email.toLowerCase()) {
      const second = await deleteLavaSubscription(apiKey, targetId, targetEmail, fetcher);
      if (!second) return { ok: false, reason: "network" };
      if (second.ok) {
        return { ok: true, alreadyCancelled: false, contractId: targetId };
      }
      if (second.status !== 400 && second.status !== 404) {
        return { ok: false, reason: "provider_error", status: second.status };
      }
    }
  }

  const sub = await fetchLavaSubscription(apiKey, contractId, fetcher);
  if (sub) {
    if (isNonRenewingStatus(sub.subscriptionStatus, sub.periodicity)) {
      return { ok: true, alreadyCancelled: true, contractId };
    }
    const subEmail = validEmail(sub.buyer?.email);
    if (subEmail && subEmail.toLowerCase() !== email.toLowerCase()) {
      const retry = await deleteLavaSubscription(apiKey, contractId, subEmail, fetcher);
      if (!retry) return { ok: false, reason: "network" };
      if (retry.ok) {
        return { ok: true, alreadyCancelled: false, contractId };
      }
      if (retry.status !== 400 && retry.status !== 404) {
        return { ok: false, reason: "provider_error", status: retry.status };
      }
    }
  }

  return { ok: false, reason: "not_found", status: first.status };
}

/**
 * Отмена рекуррентной подписки в lava.top:
 * 1) Пробуем DELETE /api/v1/subscriptions по contractId профиля и резервным contractId из покупок;
 * 2) При 400/404 проверяем GET /api/v1/invoices/{id} и GET /api/v1/subscriptions/{id}:
 *    - если подписка уже CANCELLED / FAILED / ONE_TIME - считаем отменой и синхронизируем БД;
 *    - если есть parentInvoice.id или другой buyer.email - повторяем DELETE по ним;
 * 3) Если по contractId не нашли (или его не было) - ищем активные подписки через
 *    GET /api/v1/subscriptions?buyerEmail=...&subscriptionStatuses=ACTIVE (исключая доплаты за аккаунты):
 *    - найденные активные основные подписки отменяем через DELETE;
 *    - если активных подписок в lava.top нет (например, подписка выдана вручную или уже отменена) -
 *      подтверждаем отсутствие автопродления и синхронизируем статус в БД.
 */
export async function cancelLavaSubscriptionContract(input: {
  apiKey: string;
  contractId?: string | null;
  fallbackContractIds?: string[];
  excludeContractIds?: string[];
  addonOfferName?: string | null;
  email: string;
  fetcher?: typeof fetch;
}): Promise<CancelLavaContractResult> {
  const fetcher = input.fetcher ?? fetch;
  const excludeSet = new Set(
    (input.excludeContractIds ?? [])
      .map((id) => id?.trim().toLowerCase())
      .filter((id): id is string => Boolean(id)),
  );

  const candidates: string[] = [];
  const seen = new Set<string>();
  for (const raw of [input.contractId, ...(input.fallbackContractIds ?? [])]) {
    const id = raw?.trim();
    if (!id || !uuidSchema.safeParse(id).success) continue;
    const key = id.toLowerCase();
    if (seen.has(key) || excludeSet.has(key)) continue;
    seen.add(key);
    candidates.push(id);
  }

  for (const cid of candidates) {
    const attempt = await cancelByCandidateContract({
      apiKey: input.apiKey,
      contractId: cid,
      email: input.email,
      fetcher,
    });
    if (attempt.ok) return attempt;
    if (attempt.reason !== "not_found") return attempt;
  }

  // Fallback: проверяем список активных подписок покупателя напрямую в lava.top.
  const listUrl = new URL("https://gate.lava.top/api/v1/subscriptions");
  listUrl.searchParams.set("buyerEmail", input.email);
  listUrl.searchParams.set("subscriptionStatuses", "ACTIVE");
  listUrl.searchParams.set("size", "50");

  const listRes = await fetcher(listUrl.href, {
    method: "GET",
    headers: { "X-Api-Key": input.apiKey, Accept: "application/json" },
    signal: AbortSignal.timeout(10000),
  }).catch(() => null);

  if (!listRes) return { ok: false, reason: "network" };
  if (!listRes.ok) {
    return { ok: false, reason: "provider_error", status: listRes.status };
  }

  const listBody = (await listRes.json().catch(() => null)) as {
    items?: LavaSubscriptionItem[];
  } | null;
  const items = Array.isArray(listBody?.items) ? listBody.items : [];
  const normalizedEmail = input.email.trim().toLowerCase();

  const matchingActive = items.filter((item) => {
    const id = item.id?.trim();
    if (!id || !uuidSchema.safeParse(id).success) return false;
    if (excludeSet.has(id.toLowerCase())) return false;
    const buyerEmail = item.buyer?.email?.trim().toLowerCase();
    if (buyerEmail !== normalizedEmail) return false;
    if (item.subscriptionStatus?.trim().toUpperCase() !== "ACTIVE") return false;
    if (isAddonOfferName(item.product?.offer, input.addonOfferName)) return false;
    return true;
  });

  if (matchingActive.length === 0) {
    // В lava.top нет ни одной активной основной подписки для этого пользователя
    // (например, доступ выдан вручную/промо или подписка уже отменена).
    return { ok: true, alreadyCancelled: true, contractId: candidates[0] ?? null };
  }

  for (const item of matchingActive) {
    const id = item.id!.trim();
    const targetEmail = validEmail(item.buyer?.email) ?? input.email;
    const del = await deleteLavaSubscription(input.apiKey, id, targetEmail, fetcher);
    if (!del) return { ok: false, reason: "network" };
    if (!del.ok) {
      return { ok: false, reason: "provider_error", status: del.status };
    }
  }

  return { ok: true, alreadyCancelled: false, contractId: matchingActive[0]!.id!.trim() };
}

export async function cancelUserSubscriptionAutoRenew(
  input: {
    userId: string;
    email: string | null | undefined;
    profile: CancelSubscriptionProfile | null;
    fallbackContractIds?: string[];
    excludeContractIds?: string[];
    addonOfferName?: string | null;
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

  const cancelled = await cancelLavaSubscriptionContract({
    apiKey,
    contractId: profile?.lava_contract_id ?? null,
    ...(input.fallbackContractIds ? { fallbackContractIds: input.fallbackContractIds } : {}),
    ...(input.excludeContractIds ? { excludeContractIds: input.excludeContractIds } : {}),
    ...(input.addonOfferName !== undefined ? { addonOfferName: input.addonOfferName } : {}),
    email,
    ...(deps.fetcher ? { fetcher: deps.fetcher } : {}),
  });

  if (!cancelled.ok) {
    log(
      `lava.top cancel subscription failed: ${cancelled.reason}${cancelled.status ? ` (${cancelled.status})` : ""}`,
    );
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
