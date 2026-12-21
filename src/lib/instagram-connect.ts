/**
 * Подключение Instagram и Facebook через OAuth: чистые помощники без сети.
 * Пароль человек вводит только на странице самой сети. К нам возвращаются
 * id аккаунта и @username в адресе или шаг выбора страницы (headless).
 */

/** Профили Zernio, созданные под пользователей сайта: «reels-<user id>». */
export const USER_PROFILE_PREFIX = "reels-";

export function userProfileKey(userId: string): string {
  return `${USER_PROFILE_PREFIX}${userId}`;
}

/** Профиль Zernio принадлежит пользователю сайта, а не общему аккаунту публикации. */
export function isUserProfile(profile: { name?: unknown; externalId?: unknown } | null | undefined): boolean {
  if (!profile) return false;
  return [profile.name, profile.externalId].some(
    (v) => typeof v === "string" && v.startsWith(USER_PROFILE_PREFIX),
  );
}

/**
 * Куда вернуться после OAuth: из онбординга или из «Настроек профиля».
 * calendar и studio — старые адреса возврата (до вкладки профиля): их тоже принимаем
 * и открываем раздел Instagram в «Настройках профиля».
 */
export type ConnectFrom = "onboard" | "profile" | "calendar" | "studio" | "modules" | "chat";
export const CONNECT_FROM: readonly ConnectFrom[] = ["onboard", "profile", "calendar", "studio", "modules", "chat"];
export const IG_PARAM = "ig";

/**
 * Разрешённые адреса возврата: основной домен xReels (xreels.fun, www, app), прежний домен, прежний trygrowig.com на время переезда, превью Lovable и локальная разработка.
 * Чужой origin не пропускаем, чтобы ссылку подключения нельзя было увести на другой сайт.
 */
export function isAllowedOrigin(origin: string): boolean {
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  if (url.origin !== origin.replace(/\/+$/, "")) return false;
  const host = url.hostname.toLowerCase();
  if (url.protocol === "http:" || url.protocol === "https:") {
    if (host === "localhost" || host === "127.0.0.1") return true;
  }
  if (url.protocol !== "https:") return false;
  return (
    host === "xreels.one" ||
    host.endsWith(".xreels.one") ||
    host === "xreels.fun" ||
    host.endsWith(".xreels.fun") ||
    host === "trygrowig.com" ||
    host.endsWith(".trygrowig.com") ||
    host.endsWith(".lovable.app") ||
    host.endsWith(".lovableproject.com")
  );
}

export function connectReturnUrl(origin: string, from: ConnectFrom): string {
  return `${origin.replace(/\/+$/, "")}/cabinet?${IG_PARAM}=${from}`;
}

/** Сети, которые подключаем из кабинета через OAuth Zernio. */
export type ConnectPlatform = "instagram" | "facebook" | "tiktok";
export const CONNECT_PLATFORMS: readonly ConnectPlatform[] = ["instagram", "facebook", "tiktok"];

export type ConnectSelectStep = "select_page" | "select_account";
export const CONNECT_SELECT_STEPS: readonly ConnectSelectStep[] = ["select_page", "select_account"];

/** Промежуточный возврат headless-OAuth: нужно выбрать страницу Facebook или аккаунт Instagram. */
export type ConnectSelectReturn = {
  from: ConnectFrom;
  platform: "instagram" | "facebook";
  step: ConnectSelectStep;
  profileId: string;
  tempToken: string;
  connectToken: string;
  userProfile: Record<string, unknown> | null;
  scopes: string | null;
};

/** Страница или аккаунт для выбора после headless-OAuth. Без токенов доступа. */
export type ConnectChoice = {
  id: string;
  name: string;
  username: string;
  instagramUsername?: string;
};

export type ConnectReturn =
  | { from: ConnectFrom; ok: true; platform: ConnectPlatform; accountId: string; username: string }
  | { from: ConnectFrom; ok: false; platform: ConnectPlatform; error: string };

const RETURN_PARAMS = [
  IG_PARAM,
  "connected",
  "profileId",
  "accountId",
  "username",
  "error",
  "platform",
  "error_message",
  "error_reason",
  "is_user_fixable",
  "request_id",
  "stage",
  "missing_permissions",
  "tempToken",
  "userProfile",
  "step",
  "connect_token",
  "scopes",
  "pendingDataToken",
  "headless",
];

/**
 * Разбирает адрес возврата Zernio: connected=instagram|facebook&accountId=…&username=… или error=…&platform=….
 * username у Facebook - название выбранной страницы.
 */
/** userProfile в адресе закодирован дважды: после разбора query декодируем ещё раз, если нужно. */
export function parseConnectUserProfile(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null;
  const attempts = [raw, (() => { try { return decodeURIComponent(raw); } catch { return ""; } })()].filter(Boolean);
  for (const value of attempts) {
    try {
      const parsed: unknown = JSON.parse(value);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
      if (typeof parsed === "string") {
        const again: unknown = JSON.parse(parsed);
        if (again && typeof again === "object" && !Array.isArray(again)) return again as Record<string, unknown>;
      }
    } catch {
      // следующий вариант
    }
  }
  return null;
}

/**
 * Разбирает промежуточный возврат headless-OAuth: step=select_page|select_account.
 * Токены одноразовые, из адреса их нужно сразу убрать.
 */
export function parseConnectSelect(search: string): ConnectSelectReturn | null {
  const q = new URLSearchParams(search);
  const raw = q.get(IG_PARAM);
  if (!raw || !(CONNECT_FROM as readonly string[]).includes(raw)) return null;
  const step = q.get("step");
  if (step !== "select_page" && step !== "select_account") return null;
  const profileId = q.get("profileId") ?? "";
  const tempToken = q.get("tempToken") ?? "";
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(profileId) || !tempToken || tempToken.length > 8192) return null;
  const connectToken = q.get("connect_token") ?? "";
  if (connectToken.length > 4096) return null;
  const from = raw as ConnectFrom;
  const platform = step === "select_page" ? ("facebook" as const) : ("instagram" as const);
  const scopes = q.get("scopes");
  return {
    from,
    platform,
    step,
    profileId,
    tempToken,
    connectToken,
    userProfile: parseConnectUserProfile(q.get("userProfile")),
    scopes: scopes && scopes.length <= 2000 ? scopes : null,
  };
}

export function parseConnectReturn(search: string): ConnectReturn | null {
  if (parseConnectSelect(search)) return null;
  const q = new URLSearchParams(search);
  const raw = q.get(IG_PARAM);
  if (!raw || !(CONNECT_FROM as readonly string[]).includes(raw)) return null;
  const from = raw as ConnectFrom;
  const accountId = q.get("accountId") ?? "";
  const connected = q.get("connected");
  if ((connected === "instagram" || connected === "facebook" || connected === "tiktok") && /^[A-Za-z0-9_-]{1,64}$/.test(accountId)) {
    const username = (q.get("username") ?? "").replace(/^@/, "").slice(0, connected === "facebook" ? 120 : 60);
    return { from, ok: true, platform: connected, accountId, username };
  }
  const rawPlatform = q.get("platform") ?? connected;
  const platform: ConnectPlatform =
    rawPlatform === "facebook" ? "facebook" : rawPlatform === "tiktok" ? "tiktok" : "instagram";
  return { from, ok: false, platform, error: (q.get("error") ?? "cancelled").slice(0, 80) };
}

/** Убирает параметры возврата из адреса, остальное оставляет. */
export function stripConnectParams(search: string): string {
  const q = new URLSearchParams(search);
  for (const key of RETURN_PARAMS) q.delete(key);
  const rest = q.toString();
  return rest ? `?${rest}` : "";
}

type DemoEntry = Record<string, unknown>;

function entryLabel(e: DemoEntry): string {
  for (const k of ["dimension", "key", "name", "label", "value"]) {
    if (typeof e[k] === "string" && e[k]) return e[k] as string;
  }
  return "";
}

function entryValue(e: DemoEntry): number {
  for (const k of ["value", "count", "percentage", "percent"]) {
    if (typeof e[k] === "number") return e[k] as number;
  }
  return 0;
}

/** Короткая сводка аудитории из /analytics/instagram/demographics: топ-3 по каждому срезу. */
export function summarizeDemographics(body: unknown): string {
  const demo = (body as { demographics?: unknown } | null)?.demographics;
  if (!demo || typeof demo !== "object") return "";
  const names: Record<string, string> = { age: "возраст", gender: "пол", country: "страна", city: "город" };
  const parts: string[] = [];
  for (const key of ["age", "gender", "country", "city"]) {
    const list = (demo as Record<string, unknown>)[key];
    if (!Array.isArray(list)) continue;
    const top = (list as DemoEntry[])
      .filter((e) => e && typeof e === "object" && entryLabel(e))
      .sort((a, b) => entryValue(b) - entryValue(a))
      .slice(0, 3)
      .map(entryLabel);
    if (top.length) parts.push(`${names[key]}: ${top.join(", ")}`);
  }
  return parts.join("; ");
}

export const CAPTIONS_MAX = 20;
const CAPTION_CHARS = 300;
const CONTEXT_CHARS = 6000;

/**
 * Данные аккаунта для разбора ниши: имя, @username, подписи последних постов
 * и сводка аудитории. Био и сайт Zernio не отдаёт.
 */
export function instagramContext(p: {
  username: string;
  displayName?: string;
  followers?: number | null;
  captions?: string[];
  demographics?: string;
}): { about: string; context: string } {
  const name = (p.displayName ?? "").trim();
  const handle = p.username ? `@${p.username.replace(/^@/, "")}` : "";
  const about = [name, handle].filter(Boolean).join(" · ") || "Instagram";
  const captions = (p.captions ?? [])
    .map((c) => c.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .slice(0, CAPTIONS_MAX)
    .map((c, i) => `${i + 1}. ${c.slice(0, CAPTION_CHARS)}`);
  const lines = [
    `Instagram: ${about}`,
    typeof p.followers === "number" ? `Подписчиков: ${p.followers}` : "",
    p.demographics ? `Аудитория: ${p.demographics}` : "",
    captions.length ? `Подписи последних постов:\n${captions.join("\n")}` : "",
  ].filter(Boolean);
  return { about: about.slice(0, 600), context: lines.join("\n").slice(0, CONTEXT_CHARS) };
}
