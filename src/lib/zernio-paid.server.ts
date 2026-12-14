/**
 * Платный ли аккаунт Zernio пользователя (1.461). У Zernio нет тарифов «бесплатный/платный»:
 * бесплатно - до 2 аккаунтов без карты. Считаем платным ТОЛЬКО если у аккаунта Zernio есть
 * сохранённый способ оплаты: GET https://zernio.com/api/v1/billing/payment-methods и paymentMethods[] не пуст.
 * Любая ошибка, 401/403, таймаут, неожиданный ответ или пустой список - бесплатный (счётчик скрыт).
 * Читаем только своим ключом пользователя; общий ключ сайта не используем. Ключ никуда не пишем.
 */

const URL_PM = "https://zernio.com/api/v1/billing/payment-methods";
const TTL_MS = 5 * 60 * 1000;
const cache = new Map<string, { paid: boolean; at: number }>();

/** Разбор ответа: платно только при непустом массиве paymentMethods. */
export function paidFromPaymentMethods(body: unknown): boolean {
  if (!body || typeof body !== "object") return false;
  const list = (body as { paymentMethods?: unknown }).paymentMethods;
  return Array.isArray(list) && list.length > 0;
}

export async function zernioPaidByKey(
  key: string,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  try {
    const res = await fetchImpl(URL_PM, {
      method: "GET",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(8_000),
    });
    if (res.status !== 200) return false;
    return paidFromPaymentMethods(await res.json());
  } catch {
    return false;
  }
}

/** Для кабинета: только свой ключ пользователя. Нет ключа или владелец (ключ сайта) - не платно. */
export async function userZernioPaid(userId: string): Promise<boolean> {
  const { loadUserZernioKey, isZernioOwner } = await import("./zernio-key.server");
  if (await isZernioOwner(userId)) return false;
  const key = await loadUserZernioKey(userId);
  if (!key) return false;
  const hit = cache.get(userId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.paid;
  const paid = await zernioPaidByKey(key);
  cache.set(userId, { paid, at: Date.now() });
  return paid;
}

/** Сброс кэша после сохранения или удаления ключа. */
export function forgetZernioPaid(userId: string): void {
  cache.delete(userId);
}
