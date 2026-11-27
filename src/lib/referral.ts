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
export const REFERRAL_REWARD_PERCENT = 20;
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

/** Начисление пригласившему в копейках: 20% от суммы оплаты (сумма сначала округляется до копейки). */
export function referralRewardKopecks(amount: number, percent = REFERRAL_REWARD_PERCENT): number {
  if (!Number.isFinite(amount) || amount <= 0 || !Number.isFinite(percent) || percent <= 0) return 0;
  const kopecks = Math.round(amount * 100);
  return Math.round((kopecks * percent) / 100);
}

/** Начисление пригласившему в рублях (до копейки) - так же, как record_referral_earning в базе. */
export function referralReward(amount: number, percent = REFERRAL_REWARD_PERCENT): number {
  return referralRewardKopecks(amount, percent) / 100;
}

export type ReferralSummary = {
  code: string;
  /** Регистрации по ссылке. */
  invited: number;
  /** Друзья, у которых была хотя бы одна оплата. */
  paid: number;
  /** Текущий баланс, ₽. */
  balance: number;
  currency: string;
  /** Переходы по ссылке. */
  clicks: number;
  /** Всего начислено, ₽. */
  earned: number;
  /** Процент с каждой оплаты друга. */
  percent: number;
};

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
    clicks: num(row["clicks"]),
    earned: row["earned"] == null ? num(row["balance"]) : num(row["earned"]),
    percent: row["reward_percent"] == null ? REFERRAL_REWARD_PERCENT : num(row["reward_percent"]),
  };
}

export type ReferralHistoryItem = {
  at: string;
  /** Начислено, ₽ (отрицательное - списание). */
  amount: number;
  /** Сколько заплатил друг, ₽. */
  payment: number;
  /** Почта друга маской: iq***@gmail.com. */
  friend: string;
  kind: "first" | "renewal";
};

/** Почта друга для списка начислений: первые две буквы и домен. */
export function maskEmail(email: string | null | undefined): string {
  const e = (email ?? "").trim().toLowerCase();
  const at = e.indexOf("@");
  if (at <= 0) return "***";
  return `${e.slice(0, Math.min(2, at))}***@${e.slice(at + 1)}`;
}

/** Ответ referral_history(): только корректные строки, новые сверху. */
export function parseReferralHistory(rows: unknown): ReferralHistoryItem[] {
  if (!Array.isArray(rows)) return [];
  const out: ReferralHistoryItem[] = [];
  for (const raw of rows) {
    if (!raw || typeof raw !== "object") continue;
    const row = raw as Record<string, unknown>;
    const at = typeof row["created_at"] === "string" ? row["created_at"] : null;
    const amount = Number(row["reward_amount"]);
    if (!at || !Number.isFinite(amount)) continue;
    const payment = Number(row["payment_amount"]);
    const friend = typeof row["friend"] === "string" && row["friend"].includes("***") ? row["friend"] : "***";
    out.push({
      at,
      amount,
      payment: Number.isFinite(payment) ? payment : 0,
      friend,
      kind: row["event_type"] === "subscription.recurring.payment.success" ? "renewal" : "first",
    });
  }
  return out.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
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

/** Баланс для «Пригласи друга»: «795 ₽», «1 590,50 ₽». */
export function formatRub(amount: number): string {
  const fixed = Number.isInteger(amount) ? String(amount) : amount.toFixed(2).replace(".", ",");
  const [int, frac] = fixed.split(",");
  const grouped = int!.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return `${grouped}${frac ? `,${frac}` : ""} ₽`;
}
