/**
 * Конфиг разовых пакетов докупки несгораемых кредитов через Lava.top (ONE_TIME, RUB).
 * Чем больше пакет, тем ниже цена за 1 кредит.
 */

export type CreditTopupPackId = "pack_500" | "pack_1000" | "pack_2500" | "pack_5000" | "pack_10000";

export type CreditTopupEnvKey =
  | "LAVA_CREDITS_500_OFFER_ID"
  | "LAVA_CREDITS_1000_OFFER_ID"
  | "LAVA_CREDITS_2500_OFFER_ID"
  | "LAVA_CREDITS_5000_OFFER_ID"
  | "LAVA_CREDITS_10000_OFFER_ID";

export type CreditTopupPack = {
  id: CreditTopupPackId;
  credits: number;
  priceRub: number;
  pricePerCreditRub: number;
  discountPercent: number;
  offerName: string;
  envKey: CreditTopupEnvKey;
  badge: string | null;
};

export const CREDIT_TOPUP_PACKS: readonly CreditTopupPack[] = [
  {
    id: "pack_500",
    credits: 500,
    priceRub: 1190,
    pricePerCreditRub: 2.38,
    discountPercent: 0,
    offerName: "xReels - 500 кредитов",
    envKey: "LAVA_CREDITS_500_OFFER_ID",
    badge: null,
  },
  {
    id: "pack_1000",
    credits: 1000,
    priceRub: 2261,
    pricePerCreditRub: 2.261,
    discountPercent: 5,
    offerName: "xReels - 1000 кредитов",
    envKey: "LAVA_CREDITS_1000_OFFER_ID",
    badge: "-5%",
  },
  {
    id: "pack_2500",
    credits: 2500,
    priceRub: 5355,
    pricePerCreditRub: 2.142,
    discountPercent: 10,
    offerName: "xReels - 2500 кредитов",
    envKey: "LAVA_CREDITS_2500_OFFER_ID",
    badge: "-10%",
  },
  {
    id: "pack_5000",
    credits: 5000,
    priceRub: 10115,
    pricePerCreditRub: 2.023,
    discountPercent: 15,
    offerName: "xReels - 5000 кредитов",
    envKey: "LAVA_CREDITS_5000_OFFER_ID",
    badge: "-15%",
  },
  {
    id: "pack_10000",
    credits: 10000,
    priceRub: 19040,
    pricePerCreditRub: 1.904,
    discountPercent: 20,
    offerName: "xReels - 10000 кредитов",
    envKey: "LAVA_CREDITS_10000_OFFER_ID",
    badge: "-20%",
  },
] as const;

const OFFER_UUID_RE = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function normalizeOfferName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[—–]/g, "-")
    .replace(/\s+/g, " ");
}

export function creditTopupPackById(id: string | null | undefined): CreditTopupPack | null {
  if (!id) return null;
  return CREDIT_TOPUP_PACKS.find((p) => p.id === id) ?? null;
}

export function creditTopupPackFromOffer(offerName: string | null | undefined): CreditTopupPack | null {
  if (!offerName) return null;
  const norm = normalizeOfferName(offerName);
  if (!norm) return null;
  return CREDIT_TOPUP_PACKS.find((p) => normalizeOfferName(p.offerName) === norm) ?? null;
}

function parseReceiptAmount(raw: unknown): number | null {
  const n = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() ? Number(raw) : NaN;
  return Number.isFinite(n) && n > 0 && n < 10_000_000 ? Math.round(n * 100) / 100 : null;
}

/**
 * Сверка суммы и валюты чека с ценой пакета.
 * Если сумма указана в чеке, она должна быть в RUB и совпадать с priceRub.
 */
export function creditTopupInvoiceMatchesPrice(
  pack: CreditTopupPack,
  receipt: { amount?: unknown; currency?: unknown } | null | undefined,
): boolean {
  if (receipt?.amount == null || receipt.amount === "") return true;
  const amount = parseReceiptAmount(receipt.amount);
  if (amount == null) return false;
  const currency = typeof receipt.currency === "string" ? receipt.currency.trim() : "";
  if (currency && currency.toUpperCase() !== "RUB") return false;
  return Math.round(amount) === pack.priceRub;
}

export function configuredCreditTopupOfferId(
  packId: CreditTopupPackId,
  env: Record<string, string | undefined>,
): string | null {
  const pack = creditTopupPackById(packId);
  if (!pack) return null;
  const raw = env[pack.envKey]?.trim();
  return raw && OFFER_UUID_RE.test(raw) ? raw.toLowerCase() : null;
}

export function formatRubPrice(rub: number): string {
  return Math.max(0, Math.round(rub)).toLocaleString("ru-RU").replace(/\u00a0|\u202f/g, " ") + " ₽";
}

export function formatRubPerCredit(rub: number): string {
  return rub.toFixed(2).replace(".", ",") + " ₽/кр";
}
