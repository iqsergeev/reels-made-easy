/** Аккаунты кабинета: весь контакт с бэкендом (Lovable Cloud) собран здесь. */
import { supabase } from "@/integrations/supabase/client";
import { forgetAuthUser, getAuthUser } from "@/lib/auth-user";
import { cabinetDict } from "./cabinet-i18n";
import { authCopy } from "./auth-copy";
import { parseVerifyTokenHash } from "./auth-verify-link";
import type { Lang } from "./i18n";

export type AuthResult = { ok: true } | { ok: false; message: string };

/** Аккаунты подключены — предупреждение в формах не показывается. */
export const AUTH_READY = true;
export const EMAIL_CODE_WAIT_MS = 15_000;

function translate(message: string, lang: Lang = "ru"): string {
  const t = cabinetDict(lang).auth;
  const m = message.toLowerCase();
  if (m.includes("rate limit") || m.includes("security purposes") || m.includes("too many")) {
    return t.rateLimit;
  }
  if (m.includes("expired") || m.includes("invalid") || m.includes("token")) return t.codeInvalid;
  return t.generic;
}

/**
 * Шаг 1 входа и регистрации: письмо с кодом на почту. Аккаунт создаётся при первом верном коде
 * (shouldCreateUser), язык кладём в данные нового аккаунта. В письме есть и код, и ссылка.
 */
export async function requestEmailCode(email: string, lang: Lang = "ru"): Promise<AuthResult> {
  let alarm: ReturnType<typeof setTimeout> | undefined;
  try {
    const attempt = supabase.auth.signInWithOtp({
      email: email.trim(),
      options: {
        shouldCreateUser: true,
        emailRedirectTo: `${window.location.origin}/cabinet?section=chat`,
        data: { locale: lang },
      },
    });
    const deadline = new Promise<null>((resolve) => {
      alarm = setTimeout(() => resolve(null), EMAIL_CODE_WAIT_MS);
    });
    const response = await Promise.race([attempt, deadline]);
    if (!response) return { ok: false, message: authCopy(lang).sendCodeTimeout };
    if (response.error) return { ok: false, message: translate(response.error.message, lang) };
    return { ok: true };
  } catch {
    return { ok: false, message: authCopy(lang).sendCodeNetworkError };
  } finally {
    if (alarm !== undefined) clearTimeout(alarm);
  }
}

/** Шаг 2: проверяем код из письма. При успехе сессия уже открыта. */
export async function verifyEmailCode(
  email: string,
  code: string,
  lang: Lang = "ru",
): Promise<AuthResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const attempt = supabase.auth.verifyOtp({
      email: email.trim(),
      token: code.trim(),
      type: "email",
    });
    const deadline = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), EMAIL_CODE_WAIT_MS);
    });
    const response = await Promise.race([attempt, deadline]);
    if (!response) return { ok: false, message: authCopy(lang).verifyTimeout };
    if (response.error) return { ok: false, message: translate(response.error.message, lang) };
    forgetAuthUser(supabase);
    return { ok: true };
  } catch {
    return { ok: false, message: authCopy(lang).verifyTimeout };
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/** Confirm the canonical link after an explicit click. Never log the credential or retry. */
export async function verifyEmailLinkHash(tokenHash: string, lang: Lang = "ru"): Promise<AuthResult> {
  const copy = authCopy(lang);
  if (parseVerifyTokenHash(`#token_hash=${tokenHash}`) !== tokenHash) return { ok: false, message: copy.code.linkFailed };
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const attempt = supabase.auth.verifyOtp({ token_hash: tokenHash, type: "email" });
    const deadline = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), EMAIL_CODE_WAIT_MS);
    });
    const response = await Promise.race([attempt, deadline]);
    if (!response) return { ok: false, message: copy.code.linkConnection };
    if (response.error) return { ok: false, message: copy.code.linkFailed };
    forgetAuthUser(supabase);
    return { ok: true };
  } catch {
    return { ok: false, message: copy.code.linkConnection };
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/** Почта вошедшего — ею подписан кабинет. null, если сессии нет. */
export async function currentEmail(): Promise<string | null> {
  const { data } = await getAuthUser(supabase);
  return data.user?.email ?? null;
}

/** Есть ли в браузере действующая сессия (без запроса к серверу, если токен свежий). */
export async function hasSession(): Promise<boolean> {
  try {
    const { data } = await supabase.auth.getSession();
    return Boolean(data.session);
  } catch {
    return false;
  }
}

/**
 * Обычный «Выйти»: закрывает сессию только на этом устройстве (scope "local").
 * По умолчанию supabase-js делает scope "global" и убивал сессии на всех остальных устройствах -
 * там человека выкидывало на вход при следующем обновлении токена.
 */
export async function signOut(): Promise<void> {
  forgetAuthUser(supabase);
  await supabase.auth.signOut({ scope: "local" });
}

/** Минимальная проверка почты на стороне формы, чтобы не слать заведомо плохие данные. */
export function validateEmail(email: string, lang: Lang = "ru"): string | undefined {
  const copy = authCopy(lang);
  if (!email.trim()) return copy.emailEmpty;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) return copy.emailTypo;
  return undefined;
}

/** Данные для экрана «Настройки»: почта аккаунта. */
export async function accountInfo(): Promise<{ email: string | null; newEmail: string | null }> {
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  return { email: user?.email ?? null, newEmail: user?.new_email ?? null };
}

/** Язык кабинета, сохранённый в аккаунте (user_metadata.locale). null — ещё не выбирали. */
export async function savedLocale(): Promise<Lang | null> {
  const { data } = await getAuthUser(supabase);
  const value: unknown = data.user?.user_metadata?.["locale"];
  return value === "ru" || value === "en" ? value : null;
}

/** Сохраняет язык в аккаунте, чтобы он ехал за человеком на другие устройства. */
export async function saveLocale(lang: Lang): Promise<boolean> {
  const { error } = await supabase.auth.updateUser({ data: { locale: lang } });
  if (error) console.error("save locale failed", error.message);
  return !error;
}
