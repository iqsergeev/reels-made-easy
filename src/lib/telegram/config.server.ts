/**
 * Настройки бота. На сервере нужен один секрет - TELEGRAM_BOT_TOKEN (секреты Lovable Cloud).
 * Секрет вебхука выводится из токена (HMAC-SHA256), отдельно его заводить не нужно.
 * Токен и секрет никогда не логируем и не отдаём браузеру.
 */
import { cleanBotUsername } from "./link";

export const DEFAULT_BOT_USERNAME = "x_reels_bot";
export const WEBHOOK_SECRET_LABEL = "tg-webhook";
export const WEBHOOK_PATH = "/api/public/telegram-webhook";

export type TelegramConfig = { token: string; username: string };

export function telegramConfig(
  env: Record<string, string | undefined> = process.env,
): TelegramConfig | null {
  const token = (env["TELEGRAM_BOT_TOKEN"] ?? "").trim();
  if (!/^\d{5,16}:[A-Za-z0-9_-]{30,64}$/.test(token)) return null;
  const username = cleanBotUsername(env["TELEGRAM_BOT_USERNAME"]) ?? DEFAULT_BOT_USERNAME;
  return { token, username };
}

/** secret_token для setWebhook: hex(HMAC-SHA256(key = токен, message = "tg-webhook")), 64 знака [0-9a-f]. */
export async function webhookSecret(token: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(token),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(WEBHOOK_SECRET_LABEL));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Сравнение без раннего выхода. */
export function safeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}
