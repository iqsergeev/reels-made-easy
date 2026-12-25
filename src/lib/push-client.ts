/**
 * Клиент Web Push: включить/выключить «Уведомления о готовности видео» в этом браузере.
 */
import { supabase } from "@/integrations/supabase/client";

export type PushState = "unsupported" | "denied" | "off" | "on";

const HINT_KEY = "xreels-push-hint-hidden";

export function pushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(b64);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function authHeaders(): Promise<Record<string, string> | null> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: "Bearer " + token, "Content-Type": "application/json" } : null;
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!pushSupported()) return null;
  const existing = await navigator.serviceWorker.getRegistration("/");
  if (existing) return existing;
  try {
    return await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  } catch {
    return null;
  }
}

export async function getPushState(): Promise<PushState> {
  if (!pushSupported()) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  try {
    const reg = await navigator.serviceWorker.getRegistration("/");
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (!sub || Notification.permission !== "granted") return "off";
    const headers = await authHeaders();
    if (!headers) return "off";
    const res = await fetch("/api/push/subscription?endpoint=" + encodeURIComponent(sub.endpoint), {
      headers,
    });
    if (!res.ok) return "off";
    const data = (await res.json()) as { subscribed?: boolean };
    return data.subscribed ? "on" : "off";
  } catch {
    return "off";
  }
}

export async function enablePush(lang: "ru" | "en"): Promise<PushState> {
  if (!pushSupported()) return "unsupported";
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "denied" : "off";
  const reg = await registration();
  if (!reg) return "unsupported";
  await navigator.serviceWorker.ready;
  const keyRes = await fetch("/api/public/push-vapid", { cache: "no-store" });
  const keyData = (await keyRes.json().catch(() => null)) as { publicKey?: string | null } | null;
  if (!keyData?.publicKey) return "unsupported";
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(keyData.publicKey),
    });
  }
  const headers = await authHeaders();
  if (!headers) return "off";
  const json = sub.toJSON();
  const res = await fetch("/api/push/subscription", {
    method: "POST",
    headers,
    body: JSON.stringify({ endpoint: sub.endpoint, keys: json.keys, lang }),
  });
  return res.ok ? "on" : "off";
}

export async function disablePush(): Promise<PushState> {
  if (!pushSupported()) return "unsupported";
  try {
    const reg = await navigator.serviceWorker.getRegistration("/");
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (sub) {
      const headers = await authHeaders();
      if (headers) {
        await fetch("/api/push/subscription", {
          method: "DELETE",
          headers,
          body: JSON.stringify({ endpoint: sub.endpoint }),
        }).catch(() => undefined);
      }
      await sub.unsubscribe().catch(() => false);
    }
  } catch {
    // остаёмся в текущем состоянии браузера
  }
  return "off";
}

export function pushHintHidden(): boolean {
  try {
    return window.localStorage.getItem(HINT_KEY) === "1";
  } catch {
    return false;
  }
}

export function hidePushHint(): void {
  try {
    window.localStorage.setItem(HINT_KEY, "1");
  } catch {
    // приватный режим
  }
}
