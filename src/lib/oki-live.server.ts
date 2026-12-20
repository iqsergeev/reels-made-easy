/**
 * «Живой разговор» с OKI (1.418): потоковый голос через внешний релей.
 * Сайт только выдаёт браузеру короткий подписанный токен (HMAC-SHA256, общий секрет OKI_LIVE_SECRET) - и только
 * после серверной проверки подписки (как у чата OKI). Ключ ИИ на сайт и в браузер не попадает: он хранится на релее.
 * Релей проверяет подпись, срок, одноразовость, режет длину сессии и дневной лимит.
 * Выключатель: OKI_LIVE=off. Секрет и токены не логируем.
 */
import { createHmac, randomUUID } from "node:crypto";

/** Длина одной сессии, секунд (релей режет так же). */
export const OKI_LIVE_SESSION_MAX_S = 300;
/** Сколько секунд токен годен для подключения. */
export const OKI_LIVE_TOKEN_TTL_S = 60;
export const OKI_LIVE_WS_PATH = "/api/oki-live/ws";

export type OkiLiveTokenPayload = { u: string; sid: string; iat: number; exp: number; max: number; paid: true };

function b64url(buf: Buffer | string): string {
  return Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function signOkiLiveToken(secret: string, payload: OkiLiveTokenPayload): string {
  const p = b64url(JSON.stringify(payload));
  const sig = createHmac("sha256", secret).update("v1." + p).digest();
  return "v1." + p + "." + b64url(sig);
}

export function readOkiLiveSecret(): string | null {
  const flag = (process.env["OKI_LIVE"] ?? "").trim().toLowerCase();
  if (flag === "off" || flag === "0" || flag === "false") return null;
  const s = process.env["OKI_LIVE_SECRET"]?.trim();
  return s && s.length >= 32 ? s : null;
}

/** Адрес релея для браузера: тот же хост, что у сайта (wss через Caddy). */
export function okiLiveUrl(requestUrl: string | null | undefined, token: string): string {
  let host = "xreels.one";
  try {
    if (requestUrl) {
      const u = new URL(requestUrl);
      if (u.hostname && u.hostname !== "localhost" && !u.hostname.startsWith("127.")) host = u.host;
    }
  } catch {
    /* запасной хост */
  }
  return "wss://" + host + OKI_LIVE_WS_PATH + "?t=" + encodeURIComponent(token);
}

export function issueOkiLiveToken(secret: string, userId: string, now = Date.now()): string {
  const iat = Math.floor(now / 1000);
  return signOkiLiveToken(secret, {
    u: userId,
    sid: randomUUID(),
    iat,
    exp: iat + OKI_LIVE_TOKEN_TTL_S,
    max: OKI_LIVE_SESSION_MAX_S,
    paid: true,
  });
}
