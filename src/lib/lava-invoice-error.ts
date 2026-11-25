/**
 * Разбор отказа lava.top при создании счёта (POST /api/v3/invoice).
 * Возвращает понятный текст для покупателя и короткую причину для логов и диагностики:
 * статус и сообщение lava.top без ссылок и без длинных хвостов. Ключей и токенов в ответе lava.top нет.
 */
export type LavaInvoiceFailure = { error: string; reason: string };

const GENERIC = "Не удалось создать оплату, попробуй ещё раз";
const UNAVAILABLE = "Оплата временно недоступна. Мы уже чиним, попробуй чуть позже.";

export function lavaReason(status: number | "network", body: unknown): string {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const parts = [b["error"], b["message"], b["details"] && JSON.stringify(b["details"])]
    .filter((x): x is string => typeof x === "string" && x.length > 0 && x !== "{}")
    .join(" | ");
  const text = (parts || (typeof body === "string" ? body : "")).replace(/https?:\/\/\S+/g, "<url>");
  return `lava ${status}${text ? `: ${text}` : ""}`.slice(0, 300);
}

export function lavaInvoiceFailure(status: number | "network", body: unknown): LavaInvoiceFailure {
  const reason = lavaReason(status, body);
  const low = reason.toLowerCase();
  // lava.top не принимает почту самого продавца и некоторые некорректные адреса.
  if (low.includes("email") || low.includes("почт")) {
    return { error: "С этой почтой оплатить нельзя. Укажи другую почту.", reason };
  }
  // Ключ не подходит, оффер не найден или выключен - покупатель тут ничего не исправит.
  if (status === 401 || status === 403 || status === 404) return { error: UNAVAILABLE, reason };
  return { error: GENERIC, reason };
}
