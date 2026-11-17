/**
 * Подтверждение почты на уровне приложения (поверх автоподтверждения Supabase Auth).
 * Чистые помощники: токен, хэш, статус. Сеть и база - в email-verification.functions.ts.
 */
import { createHash, randomBytes } from "node:crypto";

/** Сколько живёт ссылка из письма. */
export const EMAIL_TOKEN_TTL_HOURS = 24;
/** Не чаще одного письма в минуту и не больше пяти в час на человека. */
export const EMAIL_RESEND_SECONDS = 60;
export const EMAIL_MAX_PER_HOUR = 5;
import { VERIFY_PARAM } from "./email-verify-link";
export { VERIFY_PARAM };

const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

/** Новый токен: 32 случайных байта в base64url (43 символа). */
export function newEmailToken(): string {
  return randomBytes(32).toString("base64url");
}

export function isEmailToken(value: unknown): value is string {
  return typeof value === "string" && TOKEN_RE.test(value);
}

/** В базе храним только SHA-256 токена. */
export function hashEmailToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function sameEmail(a: string | null | undefined, b: string | null | undefined): boolean {
  return Boolean(a && b && a.trim().toLowerCase() === b.trim().toLowerCase());
}

export type EmailStatus = "verified" | "unverified" | "unavailable";

/** Подтверждена, только если подтверждали именно текущую почту. */
export function emailStatus(
  row: { email_verified_at?: string | null; email_verified_for?: string | null } | null,
  currentEmail: string | null | undefined,
): Exclude<EmailStatus, "unavailable"> {
  return row?.email_verified_at && sameEmail(row.email_verified_for, currentEmail) ? "verified" : "unverified";
}

/** Ссылка, куда вернёт письмо: кабинет, раздел почты, токен в адресе. */
export function verifyReturnUrl(origin: string, token: string): string {
  return `${origin.replace(/\/+$/, "")}/cabinet?settings=email&${VERIFY_PARAM}=${token}`;
}

/** Можно ли слать ещё письмо: по времени прошлых запросов (новые первыми). */
export function canResend(recent: string[], now = Date.now()): "ok" | "too_soon" | "too_many" {
  const times = recent.map((t) => Date.parse(t)).filter(Number.isFinite);
  if (times.some((t) => now - t < EMAIL_RESEND_SECONDS * 1000)) return "too_soon";
  if (times.filter((t) => now - t < 3_600_000).length >= EMAIL_MAX_PER_HOUR) return "too_many";
  return "ok";
}
