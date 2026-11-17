/**
 * Реферальная программа: чистые помощники без сети.
 *
 * Ссылка вида https://trygrowig.com/?ref=<код>. Код из адреса сохраняем в браузере
 * (localStorage + cookie, REF_TTL_DAYS) до регистрации, потом привязываем к новому
 * аккаунту (claim_referral, миграция 0023). Самореферал и старые аккаунты отсекает база.
 */

export const REF_PARAM = "ref";
export const REF_STORAGE_KEY = "reels.ref";
export const REF_COOKIE = "reels_ref";
/** Сколько дней помним код из ссылки, если человек не зарегистрировался сразу. */
export const REF_TTL_DAYS = 30;
/** Доля пригласившего с каждой оплаты приглашённого (в базе - referrers.reward_percent). */
export const REFERRAL_REWARD_PERCENT = 50;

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

/** Начисление пригласившему: 50% от суммы оплаты, до копеек. */
export function referralReward(amount: number, percent = REFERRAL_REWARD_PERCENT): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return Math.round(amount * percent) / 100;
}

export type ReferralSummary = { code: string; invited: number; paid: number; balance: number; currency: string };

/** Ответ referral_summary(): пусто - у человека ссылки нет. */
export function parseReferralSummary(rows: unknown): ReferralSummary | null {
  const row = Array.isArray(rows) ? (rows[0] as Record<string, unknown> | undefined) : null;
  if (!row) return null;
  const code = normalizeRefCode(row["code"]);
  if (!code) return null;
  const num = (v: unknown) => {
    const n = typeof v === "number" ? v : Number(v);
    return Number.isFinite(n) ? n : 0;
  };
  return {
    code,
    invited: num(row["invited"]),
    paid: num(row["paid"]),
    balance: num(row["balance"]),
    currency: typeof row["currency"] === "string" ? row["currency"] : "RUB",
  };
}

/** Баланс для «Профиля»: «795 ₽», «1 590,50 ₽». */
export function formatRub(amount: number): string {
  const fixed = Number.isInteger(amount) ? String(amount) : amount.toFixed(2).replace(".", ",");
  const [int, frac] = fixed.split(",");
  const grouped = int!.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return `${grouped}${frac ? `,${frac}` : ""} ₽`;
}
