/**
 * Остаток баланса в модулях ElevenLabs и HeyGen (1.640): типы и подписи без сети.
 * Сам ключ пользователя читается только на сервере (module-balance.server.ts), в браузер уходят только цифры.
 */
import type { ModuleKeyId } from "./module-keys";

export type ElevenBalance = {
  kind: "elevenlabs";
  remaining: number;
  limit: number;
  resetUnix: number | null;
};
export type HeygenBalance = { kind: "heygen"; amount: number; currency: string };
export type ModuleBalance = ElevenBalance | HeygenBalance;
export type ModuleBalances = Record<ModuleKeyId, ModuleBalance | null>;

const groupRu = (n: number) =>
  Math.round(n)
    .toLocaleString("ru-RU")
    .replace(/\u00a0|\u202f/g, " ");
const groupEn = (n: number) => Math.round(n).toLocaleString("en-US");

/** Дата обновления лимита: «25.01» (день.месяц по Москве). */
export function resetDayMonth(unix: number, lang: "ru" | "en" = "ru"): string {
  const d = new Date(unix * 1000);
  if (Number.isNaN(d.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Moscow",
    day: "2-digit",
    month: "2-digit",
  }).formatToParts(d);
  const day = parts.find((p) => p.type === "day")?.value ?? "";
  const month = parts.find((p) => p.type === "month")?.value ?? "";
  return lang === "en" ? month + "/" + day : day + "." + month;
}

function money(amount: number, currency: string): string {
  const cur = (currency || "usd").toUpperCase();
  const v = amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (cur === "USD") return "$" + v;
  return v + " " + cur;
}

/** Подпись остатка для карточки и экрана модуля. */
export function moduleBalanceText(b: ModuleBalance, lang: "ru" | "en" = "ru"): string {
  if (b.kind === "elevenlabs") {
    const left = lang === "en" ? groupEn(b.remaining) : groupRu(b.remaining);
    const limit = lang === "en" ? groupEn(b.limit) : groupRu(b.limit);
    const reset = b.resetUnix ? resetDayMonth(b.resetUnix, lang) : "";
    if (lang === "en")
      return left + " of " + limit + " characters left" + (reset ? ", resets " + reset : "");
    return (
      "Осталось " + left + " из " + limit + " символов" + (reset ? ", обновится " + reset : "")
    );
  }
  const m = money(b.amount, b.currency);
  return lang === "en" ? "Balance: " + m : "Баланс: " + m;
}
