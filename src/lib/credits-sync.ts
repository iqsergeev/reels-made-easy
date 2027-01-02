import { getMyCredits } from "@/lib/credits.functions";
import { updateLiveCredits } from "@/lib/oki-chat-activity";

/**
 * Баланс кредитов без перезагрузки страницы.
 * Любой запрос кабинета, который мог списать или вернуть кредиты (серверные функции и /api),
 * после ответа запускает тихое обновление баланса. Плюс ответ с признаком «не хватает кредитов»
 * открывает понятный выбор: пополнить кредиты или выбрать подписку.
 */
export const INSUFFICIENT_CREDITS_EVENT = "xreels:insufficient-credits";
export const OPEN_SUBSCRIPTION_SCREEN_EVENT = "xreels:open-subscription-screen";

const LOW_CREDITS_RE = /insufficient_credits|"no_credits"|'no_credits'|Не хватает кредитов|Недостаточно кредитов|Not enough credits/i;

let installed = false;
let internal = 0;
let timer: number | null = null;
let followUp: number | null = null;
let lastRefresh = 0;

export async function refreshCreditsBalance(): Promise<void> {
  if (typeof window === "undefined") return;
  lastRefresh = Date.now();
  internal += 1;
  try {
    const res = await getMyCredits();
    if (res?.ok && res.credits) updateLiveCredits(res.credits);
  } catch {
    // Сеть моргнула - баланс обновится при следующем действии.
  } finally {
    internal -= 1;
  }
}

export function scheduleCreditsRefresh(delay = 350): void {
  if (typeof window === "undefined") return;
  if (timer !== null) window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    timer = null;
    void refreshCreditsBalance();
  }, delay);
  // Генерация может списать или вернуть кредиты чуть позже ответа - проверяем ещё раз.
  if (followUp !== null) window.clearTimeout(followUp);
  followUp = window.setTimeout(() => {
    followUp = null;
    void refreshCreditsBalance();
  }, 4000);
}

export function openInsufficientCreditsChoice(detail?: { source?: string }): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(INSUFFICIENT_CREDITS_EVENT, { detail: detail ?? {} }));
}

export function requestSubscriptionScreen(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(OPEN_SUBSCRIPTION_SCREEN_EVENT));
}

function urlOf(input: RequestInfo | URL): string {
  try {
    if (typeof input === "string") return input;
    if (input instanceof URL) return input.href;
    return input.url;
  } catch {
    return "";
  }
}

function methodOf(input: RequestInfo | URL, init?: RequestInit): string {
  if (init?.method) return init.method.toUpperCase();
  if (typeof Request !== "undefined" && input instanceof Request) return input.method.toUpperCase();
  return "GET";
}

function isCabinetCall(url: string): boolean {
  try {
    const u = new URL(url, window.location.href);
    if (u.origin !== window.location.origin) return false;
    return u.pathname.startsWith("/_serverFn/") || u.pathname.startsWith("/api/");
  } catch {
    return false;
  }
}

async function inspectResponse(res: Response): Promise<void> {
  try {
    const type = res.headers.get("content-type") ?? "";
    if (!/json|text|seroval/i.test(type) && type) return;
    const text = await res.clone().text();
    if (text.length > 400_000) return;
    if (LOW_CREDITS_RE.test(text)) openInsufficientCreditsChoice({ source: "response" });
  } catch {
    // Тело уже прочитано или поток - пропускаем.
  }
}

export function installCreditsAutoSync(): void {
  if (installed || typeof window === "undefined" || typeof window.fetch !== "function") return;
  installed = true;
  const original = window.fetch.bind(window);
  window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const res = await original(input as RequestInfo, init);
    try {
      if (internal === 0) {
        const url = urlOf(input);
        const method = methodOf(input, init);
        if (isCabinetCall(url)) {
          if (method !== "GET" || /montage|generation|content|story|carousel|avatar|yapping|template/i.test(url)) {
            scheduleCreditsRefresh();
          }
          void inspectResponse(res);
        }
      }
    } catch {
      // Наблюдение не должно ломать сам запрос.
    }
    return res;
  }) as typeof window.fetch;

  const onVisible = () => {
    if (document.visibilityState === "visible" && Date.now() - lastRefresh > 5000) void refreshCreditsBalance();
  };
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("focus", onVisible);
}
