/**
 * Привязка Telegram: одноразовый код для ссылки t.me/<бот>?start=<код>.
 * Код случайный (24 байта, base64url - 32 знака, Telegram разрешает до 64 знаков [A-Za-z0-9_-]),
 * в базе хранится только его sha256-хэш, живёт 15 минут.
 */
export const TELEGRAM_CODE_TTL_MS = 15 * 60 * 1000;
const CODE_BYTES = 24;
const CODE_RE = /^[A-Za-z0-9_-]{32}$/;

function base64url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function newLinkCode(): string {
  const bytes = new Uint8Array(CODE_BYTES);
  crypto.getRandomValues(bytes);
  return base64url(bytes);
}

export function isLinkCode(value: string): boolean {
  return CODE_RE.test(value);
}

export async function hashLinkCode(code: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Имя бота без @, только допустимые знаки. */
export function cleanBotUsername(raw: string | null | undefined): string | null {
  const name = (raw ?? "").trim().replace(/^@/, "");
  return /^[A-Za-z0-9_]{5,32}$/.test(name) ? name : null;
}

export function telegramDeepLink(username: string, code: string): string {
  return `https://t.me/${username}?start=${code}`;
}

/** Команда из текста: «/start abc», «/start@bot abc» -> { command: "start", arg: "abc" }. */
export function parseCommand(text: string): { command: string; arg: string } | null {
  const m = /^\/([a-z0-9_]{1,32})(?:@[A-Za-z0-9_]{1,64})?(?:\s+([\s\S]*))?$/i.exec(text.trim());
  if (!m) return null;
  return { command: (m[1] ?? "").toLowerCase(), arg: (m[2] ?? "").trim() };
}
