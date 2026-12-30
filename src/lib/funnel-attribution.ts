/**
 * XR-GROWTH-013: источник первого визита (first-touch).
 * Запоминаем в браузере при первом заходе: UTM-метки, код реферальной ссылки, сайт перехода,
 * первую страницу и язык. При первом входе в кабинет привязываем к аккаунту один раз.
 * Без личных данных: только случайный id браузера и метки из адреса.
 */
import { refCodeFromSearch, normalizeRefCode } from "./referral";

export const FUNNEL_FIRST_KEY = "xreels_first_touch_v1";
export const FUNNEL_BOUND_KEY = "xreels_first_touch_bound_v1";

export type FirstTouch = {
  vid: string;
  landing: string;
  referrer_host: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
  utm_term: string | null;
  ref: string | null;
  lang: "ru" | "en" | null;
  test: boolean;
};

const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"] as const;

function clean(v: string | null, max = 120): string | null {
  if (!v) return null;
  const s = v
    .split("")
    .filter((ch) => ch.charCodeAt(0) >= 32 && ch.charCodeAt(0) !== 127)
    .join("")
    .trim()
    .slice(0, max);
  return s || null;
}

function hostOf(referrer: string, selfHost: string): string | null {
  if (!referrer) return null;
  try {
    const h = new URL(referrer).hostname.toLowerCase();
    if (!h || h === selfHost.toLowerCase()) return null;
    return h.slice(0, 120);
  } catch {
    return null;
  }
}

function newId(): string {
  try {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  } catch {
    // fallback below
  }
  const b = new Uint8Array(16);
  for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return (
    h.slice(0, 8) +
    "-" +
    h.slice(8, 12) +
    "-" +
    h.slice(12, 16) +
    "-" +
    h.slice(16, 20) +
    "-" +
    h.slice(20)
  );
}

/** Собирает первый визит из адреса, источника перехода и языка. Чистая функция для тестов. */
export function buildFirstTouch(input: {
  pathname: string;
  search: string;
  referrer: string;
  host: string;
  lang: string | null | undefined;
  vid?: string;
}): FirstTouch {
  const q = new URLSearchParams(
    input.search.startsWith("?") ? input.search.slice(1) : input.search,
  );
  const utm = Object.fromEntries(UTM_KEYS.map((k) => [k, clean(q.get(k))])) as Record<
    (typeof UTM_KEYS)[number],
    string | null
  >;
  const ref = normalizeRefCode(refCodeFromSearch(input.search) ?? "") || null;
  const lang =
    input.lang === "en" || input.pathname === "/en" || input.pathname.startsWith("/en/")
      ? "en"
      : input.lang === "ru"
        ? "ru"
        : null;
  return {
    vid: input.vid ?? newId(),
    landing: (input.pathname || "/").slice(0, 200),
    referrer_host: hostOf(input.referrer, input.host),
    ...utm,
    ref,
    lang,
    test: q.get("xr_test") === "1",
  };
}

export function parseFirstTouch(raw: string | null): FirstTouch | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw) as Partial<FirstTouch>;
    if (!o || typeof o.vid !== "string" || !/^[0-9a-f-]{36}$/i.test(o.vid)) return null;
    return {
      vid: o.vid,
      landing: typeof o.landing === "string" ? o.landing : "/",
      referrer_host: o.referrer_host ?? null,
      utm_source: o.utm_source ?? null,
      utm_medium: o.utm_medium ?? null,
      utm_campaign: o.utm_campaign ?? null,
      utm_content: o.utm_content ?? null,
      utm_term: o.utm_term ?? null,
      ref: o.ref ?? null,
      lang: o.lang === "en" || o.lang === "ru" ? o.lang : null,
      test: o.test === true,
    };
  } catch {
    return null;
  }
}

function store(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function siteLang(): string | null {
  try {
    const l = document.documentElement.lang || localStorage.getItem("reels-lang");
    return l === "en" || l === "ru" ? l : null;
  } catch {
    return null;
  }
}

/** Первый заход: сохраняем first-touch один раз и сообщаем серверу о визите. Возвращает true, если визит новый. */
export function captureFirstTouch(): boolean {
  const s = store();
  if (!s || typeof window === "undefined") return false;
  try {
    if (parseFirstTouch(s.getItem(FUNNEL_FIRST_KEY))) return false;
    const ft = buildFirstTouch({
      pathname: window.location.pathname,
      search: window.location.search,
      referrer: document.referrer || "",
      host: window.location.hostname,
      lang: siteLang(),
    });
    s.setItem(FUNNEL_FIRST_KEY, JSON.stringify(ft));
    void import("./funnel.functions")
      .then(({ recordFunnelVisit }) => recordFunnelVisit({ data: ft }))
      .catch(() => undefined);
    return true;
  } catch {
    return false;
  }
}

export function readFirstTouch(): FirstTouch | null {
  const s = store();
  return s ? parseFirstTouch(s.getItem(FUNNEL_FIRST_KEY)) : null;
}

export function isFirstTouchBound(): boolean {
  const s = store();
  try {
    return !!s && s.getItem(FUNNEL_BOUND_KEY) === "1";
  } catch {
    return false;
  }
}

export function markFirstTouchBound(): void {
  const s = store();
  try {
    s?.setItem(FUNNEL_BOUND_KEY, "1");
  } catch {
    // не критично
  }
}
