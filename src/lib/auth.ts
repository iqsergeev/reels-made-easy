/** Аккаунты кабинета: весь контакт с бэкендом (Lovable Cloud) собран здесь. */
import { supabase } from "@/integrations/supabase/client";
import { cabinetDict } from "./cabinet-i18n";
import { authCopy } from "./auth-copy";
import type { Lang } from "./i18n";

export type AuthResult = { ok: true } | { ok: false; message: string };

/** Аккаунты подключены — предупреждение в формах не показывается. */
export const AUTH_READY = true;

function translate(message: string, lang: Lang = "ru"): string {
  const t = cabinetDict(lang).auth;
  const m = message.toLowerCase();
  if (m.includes("invalid login")) return t.invalidLogin;
  if (m.includes("email not confirmed")) return t.notConfirmed;
  if (m.includes("already registered")) return t.alreadyRegistered;
  if (m.includes("rate limit")) return t.rateLimit;
  if (m.includes("weak") || m.includes("pwned")) return t.weak;
  if (m.includes("already been registered") || m.includes("email_exists")) return t.emailTaken;
  if (m.includes("should be different")) return t.samePassword;
  if (m.includes("reauthentication")) return t.reauth;
  return t.generic;
}

export async function signUp(
  email: string,
  password: string,
  lang: Lang = "ru",
): Promise<AuthResult> {
  const { data, error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
    options: { emailRedirectTo: `${window.location.origin}/cabinet` },
  });
  if (error) return { ok: false, message: translate(error.message, lang) };
  if (!data.session) {
    return { ok: false, message: cabinetDict(lang).auth.confirmEmail };
  }
  return { ok: true };
}

export async function signIn(
  email: string,
  password: string,
  lang: Lang = "ru",
): Promise<AuthResult> {
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (error) return { ok: false, message: translate(error.message, lang) };
  return { ok: true };
}

/** Почта вошедшего — ею подписан кабинет. null, если сессии нет. */
export async function currentEmail(): Promise<string | null> {
  const { data } = await supabase.auth.getUser();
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

export async function signOut(): Promise<void> {
  await supabase.auth.signOut();
}

/** Минимальные проверки на стороне формы, чтобы не слать заведомо плохие данные. */
export function validate(
  email: string,
  password: string,
  lang: Lang = "ru",
): { email?: string; password?: string } {
  const copy = authCopy(lang);
  const errors: { email?: string; password?: string } = {};
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
    errors.email = copy.emailTypo;
  }
  if (password.length < 8) {
    errors.password = copy.passwordShort;
  }
  return errors;
}

/** Данные для экрана «Настройки»: почта и есть ли вход по паролю. */
export async function accountInfo(): Promise<{
  email: string | null;
  newEmail: string | null;
  identities: { provider: string }[];
  provider: string | null;
}> {
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  return {
    email: user?.email ?? null,
    newEmail: user?.new_email ?? null,
    identities: (user?.identities ?? []).map((identity) => ({ provider: identity.provider })),
    provider: (user?.app_metadata?.provider as string | undefined) ?? null,
  };
}

/**
 * Смена почты. Supabase шлёт письмо со ссылкой на новый адрес; если в проекте
 * включено «Secure email change», письмо приходит и на старый, и подтвердить надо оба.
 */
export async function changeEmail(email: string, lang: Lang = "ru"): Promise<AuthResult> {
  const { error } = await supabase.auth.updateUser(
    { email: email.trim() },
    { emailRedirectTo: `${window.location.origin}/cabinet?settings=email` },
  );
  if (error) return { ok: false, message: translate(error.message, lang) };
  return { ok: true };
}

/**
 * Смена пароля. Если пароль у аккаунта уже есть, сначала проверяем текущий:
 * входим им заново по текущей почте, и только потом меняем.
 */
export async function changePassword(
  currentPassword: string | null,
  nextPassword: string,
  lang: Lang = "ru",
): Promise<AuthResult> {
  const t = cabinetDict(lang).auth;
  if (currentPassword !== null) {
    const email = await currentEmail();
    if (!email) return { ok: false, message: t.sessionExpired };
    const { error: authError } = await supabase.auth.signInWithPassword({
      email,
      password: currentPassword,
    });
    if (authError) {
      const m = authError.message.toLowerCase();
      return {
        ok: false,
        message: m.includes("invalid login") ? t.wrongCurrent : translate(authError.message, lang),
      };
    }
  }
  const { error } = await supabase.auth.updateUser({ password: nextPassword });
  if (error) return { ok: false, message: translate(error.message, lang) };
  return { ok: true };
}

/** Ссылка для задания пароля без текущего: для входа по ссылке и для забытого пароля. */
export async function sendPasswordReset(lang: Lang = "ru"): Promise<AuthResult> {
  const email = await currentEmail();
  if (!email) return { ok: false, message: cabinetDict(lang).auth.sessionExpired };
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}/cabinet?settings=password`,
  });
  if (error) return { ok: false, message: translate(error.message, lang) };
  return { ok: true };
}

/**
 * «Забыл пароль?» на экране входа: письмо со ссылкой на /reset-password.
 * Есть ли такой аккаунт, не сообщаем - ответ всегда одинаковый.
 */
export async function requestPasswordReset(email: string, lang: Lang = "ru"): Promise<AuthResult> {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: `${window.location.origin}/reset-password`,
  });
  if (error) {
    const m = error.message.toLowerCase();
    // Неизвестная почта - не ошибка для человека: не раскрываем, есть ли аккаунт.
    if (m.includes("not found") || m.includes("user not")) return { ok: true };
    return { ok: false, message: translate(error.message, lang) };
  }
  return { ok: true };
}

/** Новый пароль по ссылке из письма (сессия восстановления уже открыта ссылкой). */
export async function setNewPassword(password: string, lang: Lang = "ru"): Promise<AuthResult> {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { ok: false, message: translate(error.message, lang) };
  return { ok: true };
}

/**
 * Ждём, пока клиент Supabase разберёт ссылку восстановления из адреса (#access_token…&type=recovery).
 * true - сессия есть и можно задать новый пароль.
 */
export async function recoverySessionReady(): Promise<boolean> {
  if (typeof window !== "undefined" && /error_description|error_code/.test(window.location.hash)) return false;
  try {
    const { data } = await supabase.auth.getSession();
    return Boolean(data.session);
  } catch {
    return false;
  }
}

/** Язык кабинета, сохранённый в аккаунте (user_metadata.locale). null — ещё не выбирали. */
export async function savedLocale(): Promise<Lang | null> {
  const { data } = await supabase.auth.getUser();
  const value: unknown = data.user?.user_metadata?.["locale"];
  return value === "ru" || value === "en" ? value : null;
}

/** Сохраняет язык в аккаунте, чтобы он ехал за человеком на другие устройства. */
export async function saveLocale(lang: Lang): Promise<boolean> {
  const { error } = await supabase.auth.updateUser({ data: { locale: lang } });
  if (error) console.error("save locale failed", error.message);
  return !error;
}
