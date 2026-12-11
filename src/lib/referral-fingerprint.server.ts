import { createHash } from "node:crypto";
import { getRequest } from "@tanstack/react-start/server";

/** IP клиента за прокси: первый адрес X-Forwarded-For, иначе X-Real-IP. */
export function clientIp(headers: Headers | undefined | null): string {
  if (!headers) return "";
  const xff = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = xff || headers.get("x-real-ip")?.trim() || "";
  return ip.slice(0, 64);
}

/** Хеш значения: сами IP и id устройства в базу не попадают. Пустое - пустая строка. */
export function hashMark(kind: "ip" | "dev", value: string | null | undefined): string {
  const v = (value ?? "").trim().toLowerCase();
  if (!v) return "";
  return createHash("sha256").update(`xreels-ref:${kind}:${v}`).digest("hex").slice(0, 40);
}

export function referralFingerprint(device?: string | null): { ip: string; device: string } {
  let headers: Headers | undefined;
  try {
    headers = getRequest()?.headers;
  } catch {
    headers = undefined;
  }
  return { ip: hashMark("ip", clientIp(headers)), device: hashMark("dev", device) };
}
