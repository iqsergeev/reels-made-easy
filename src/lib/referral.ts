/**
 * Реферальная программа: чистые помощники без сети.
 *
 * Ссылка вида https://xreels.one/?ref=<код>. Код из адреса сохраняем в браузере
 * (localStorage + cookie, REF_TTL_DAYS) до регистрации, потом привязываем к новому
 * аккаунту (claim_referral, миграция 0023). Самореферал и старые аккаунты отсекает база.
 */

import { REFERRAL_CONFIG } from "./referral-config";

export const REF_PARAM = "ref";
export const REF_STORAGE_KEY = "reels.ref";
export const REF_COOKIE = "reels_ref";
/** Сколько дней помним код из ссылки, если человек не зарегистрировался сразу. */
export const REF_TTL_DAYS = REFERRAL_CONFIG.cookieDays;
/** Базовая доля блогера с первой оплаты подписки приглашённого и с каждого её продления (src/lib/referral-config.ts). */
export const REFERRAL_REWARD_PERCENT = REFERRAL_CONFIG.rewardPercent;
/** Случайный id браузера для лимита регистраций с одного устройства (в базу - только хеш). */
export const REF_DEVICE_KEY = "reels.device";
/** Переход по ссылке уже посчитан в этом браузере (чтобы обновление страницы не накручивало счётчик). */
export const REF_CLICK_KEY = "reels.ref.click";

const CODE_RE = /^[a-z0-9]{4,32}$/;

/** Нормализует код из адреса или хранилища; null - если код не похож на наш. */
export function normalizeRefCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const code = raw.trim().toLowerCase();
  return CODE_RE.test(code) ? code : null;
}

/** Код из строки запроса (?ref=…). */
export function refCodeFromSearch(search: string): string | null {
  return normalizeRefCode(new URLSearchParams(search).get(REF_PARAM));
}

type StoredRef = { code: string; savedAt: number };

type KV = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Запоминает код. Новый код из новой ссылки заменяет старый. */
export function saveRefCode(storage: KV, code: string, now = Date.now()): void {
  try {
    storage.setItem(REF_STORAGE_KEY, JSON.stringify({ code, savedAt: now } satisfies StoredRef));
  } catch {
    // Приватный режим без хранилища - остаётся cookie.
  }
}

/** Код, если он ещё не устарел. */
export function readRefCode(storage: KV, now = Date.now()): string | null {
  try {
    const raw = storage.getItem(REF_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredRef>;
    const code = normalizeRefCode(parsed.code);
    if (!code || typeof parsed.savedAt !== "number") return null;
    if (now - parsed.savedAt > REF_TTL_DAYS * 86_400_000) return null;
    return code;
  } catch {
    return null;
  }
}

export function clearRefCode(storage: KV): void {
  try {
    storage.removeItem(REF_STORAGE_KEY);
  } catch {
    // нечего чистить
  }
}

/** Значение cookie с кодом (на случай, если localStorage недоступен). */
export function refCookie(code: string): string {
  return `${REF_COOKIE}=${code}; Max-Age=${REF_TTL_DAYS * 86_400}; Path=/; SameSite=Lax`;
}

export function refCodeFromCookie(cookie: string): string | null {
  for (const part of cookie.split(";")) {
    const [name, value] = part.trim().split("=");
    if (name === REF_COOKIE) return normalizeRefCode(value);
  }
  return null;
}

export function clearRefCookie(): string {
  return `${REF_COOKIE}=; Max-Age=0; Path=/; SameSite=Lax`;
}

/** Ссылка для приглашения. */
export function referralLink(origin: string, code: string): string {
  return `${origin.replace(/\/+$/, "")}/?${REF_PARAM}=${encodeURIComponent(code)}`;
}

/**
 * Данные для navigator.share: оффер только в text, ссылка только в url.
 * Без title - на Android он уходит в тему письма и некоторые мессенджеры
 * вставляют его в сообщение. Ссылку в text не дублируем: Telegram, WhatsApp
 * и iMessage сами добавляют url к тексту (iMessage - отдельным превью).
 */
export function referralShareData(offer: string, link: string): { text: string; url: string } {
  return { text: offer, url: link };
}

/** Текст для буфера, когда «Поделиться» недоступно: оффер и ссылка с новой строки. */
export function referralShareMessage(offer: string, link: string): string {
  return `${offer}\n${link}`;
}

/** Начисление пригласившему в копейках: базовая ставка от суммы оплаты (сумма сначала округляется до копейки). */
export function referralRewardKopecks(amount: number, percent: number = REFERRAL_REWARD_PERCENT): number {
  if (!Number.isFinite(amount) || amount <= 0 || !Number.isFinite(percent) || percent <= 0) return 0;
  const kopecks = Math.round(amount * 100);
  return Math.round((kopecks * percent) / 100);
}

/** Начисление пригласившему в рублях (до копейки) - так же, как record_referral_earning в базе. */
export function referralReward(amount: number, percent: number = REFERRAL_REWARD_PERCENT): number {
  return referralRewardKopecks(amount, percent) / 100;
}

export type ReferralSummary = {
  code: string;
  /** Переходы по ссылке (уникальные за сутки). */
  clicks: number;
  /** Регистрации по ссылке. */
  invited: number;
  /** Друзья с первой оплатой (без отменённых). */
  paid: number;
  /** На удержании, ₽ (первые дни после оплаты друга). */
  hold: number;
  /** Доступно, ₽ (удержание прошло). */
  available: number;
  /** На проверке, ₽ (сработала защита от накруток). */
  review: number;
  /** Всего начислено, ₽ (на удержании + доступно). */
  earned: number;
  currency: string;
  /** Процент с первой оплаты друга. */
  percent: number;
  /** Начисляется и с каждого продления подписки друга (персональная настройка). */
  rewardRecurring: boolean;
};

function num(v: unknown): number {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

/** Ответ referral_summary_v2(): пусто - у человека ссылки нет. */
export function parseReferralSummary(rows: unknown): ReferralSummary | null {
  const row = Array.isArray(rows) ? (rows[0] as Record<string, unknown> | undefined) : null;
  if (!row) return null;
  const code = normalizeRefCode(row["code"]);
  if (!code) return null;
  return {
    code,
    clicks: num(row["clicks"]),
    invited: num(row["invited"]),
    paid: num(row["paid"]),
    hold: num(row["hold"]),
    available: num(row["available"]),
    review: num(row["review"]),
    earned: num(row["earned"]),
    currency: "RUB",
    percent: row["reward_percent"] == null ? REFERRAL_REWARD_PERCENT : num(row["reward_percent"]),
    rewardRecurring: row["reward_recurring"] === true,
  };
}

export type ReferralStatus = "hold" | "available" | "review" | "reversed";

export type ReferralHistoryItem = {
  at: string;
  /** Начислено, ₽. */
  amount: number;
  /** Сколько заплатил друг, ₽. */
  payment: number;
  /** Почта друга маской: iq***@gmail.com. */
  friend: string;
  status: ReferralStatus;
  /** Когда закончится удержание. */
  holdUntil: string | null;
  /** Начисление с продления подписки, а не с первой оплаты. */
  recurring: boolean;
};

/** Почта друга для списка начислений: первые две буквы и домен. */
export function maskEmail(email: string | null | undefined): string {
  const e = (email ?? "").trim().toLowerCase();
  const at = e.indexOf("@");
  if (at <= 0) return "***";
  return `${e.slice(0, Math.min(2, at))}***@${e.slice(at + 1)}`;
}

const STATUSES: readonly ReferralStatus[] = ["hold", "available", "review", "reversed"];

/** Ответ referral_history_v2(): только корректные строки, новые сверху. */
export function parseReferralHistory(rows: unknown): ReferralHistoryItem[] {
  if (!Array.isArray(rows)) return [];
  const out: ReferralHistoryItem[] = [];
  for (const raw of rows) {
    if (!raw || typeof raw !== "object") continue;
    const row = raw as Record<string, unknown>;
    const at = typeof row["created_at"] === "string" ? row["created_at"] : null;
    const amount = Number(row["amount"]);
    if (!at || !Number.isFinite(amount)) continue;
    const status = STATUSES.includes(row["status"] as ReferralStatus) ? (row["status"] as ReferralStatus) : "review";
    const friend = typeof row["friend"] === "string" && row["friend"].includes("***") ? row["friend"] : "***";
    out.push({
      at,
      amount,
      payment: num(row["payment_amount"]),
      friend,
      status,
      holdUntil: typeof row["hold_until"] === "string" ? row["hold_until"] : null,
      recurring: row["is_recurring"] === true,
    });
  }
  return out.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}

/** Id этого браузера (создаётся один раз). Без хранилища - null. */
export function deviceId(storage: KV, random: () => string = () => crypto.randomUUID()): string | null {
  try {
    const have = storage.getItem(REF_DEVICE_KEY);
    if (have && /^[a-z0-9-]{8,64}$/i.test(have)) return have;
    const id = random();
    storage.setItem(REF_DEVICE_KEY, id);
    return id;
  } catch {
    return null;
  }
}

/** Начисление за первую оплату друга по правилам из referral-config.ts; 0 - не начисляется. */
export function firstPaymentReward(
  p: { eventType: string; amount: number; currency: string; alreadyRewarded: boolean },
  cfg: { rewardPercent: number; minPaymentRub: number } = REFERRAL_CONFIG as { rewardPercent: number; minPaymentRub: number },
): number {
  if (p.eventType !== "payment.success" || p.alreadyRewarded) return 0;
  if (p.currency !== "RUB" || !(p.amount >= cfg.minPaymentRub)) return 0;
  return referralReward(p.amount, cfg.rewardPercent);
}

/** Почта для сравнения «тот же человек»: регистр, +алиасы, точки gmail (как referral_norm_email в базе). */
export function normalizeEmailForReferral(email: string): string {
  const e = email.trim().toLowerCase();
  const at = e.lastIndexOf("@");
  if (at <= 0) return e;
  let local = e.slice(0, at).split("+")[0]!;
  let domain = e.slice(at + 1);
  if (domain === "googlemail.com") domain = "gmail.com";
  if (["ya.ru", "yandex.com", "yandex.by", "yandex.kz", "yandex.ua"].includes(domain)) domain = "yandex.ru";
  if (domain === "gmail.com") local = local.replace(/\./g, "");
  return `${local}@${domain}`;
}

/** Нужно ли посчитать переход: этот код в этом браузере ещё не считали. */
export function shouldTrackClick(storage: KV, code: string): boolean {
  try {
    return storage.getItem(REF_CLICK_KEY) !== code;
  } catch {
    return false;
  }
}

export function markClickTracked(storage: KV, code: string): void {
  try {
    storage.setItem(REF_CLICK_KEY, code);
  } catch {
    // без хранилища - не считаем повторно в этой вкладке
  }
}

/** Баланс для «Пригласи друга»: «795 ₽», «1 690,50 ₽». */
export function formatRub(amount: number): string {
  const fixed = Number.isInteger(amount) ? String(amount) : amount.toFixed(2).replace(".", ",");
  const [int, frac] = fixed.split(",");
  const grouped = int!.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return `${grouped}${frac ? `,${frac}` : ""} ₽`;
}
