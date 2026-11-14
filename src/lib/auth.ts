/** Аккаунты кабинета: весь контакт с бэкендом (Lovable Cloud) собран здесь. */
import { supabase } from "@/integrations/supabase/client";

export type AuthResult = { ok: true } | { ok: false; message: string };

/** Аккаунты подключены — предупреждение в формах не показывается. */
export const AUTH_READY = true;

function translate(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("invalid login")) return "Неверная почта или пароль";
  if (m.includes("email not confirmed")) return "Подтверди почту — ссылка пришла в письме";
  if (m.includes("already registered")) return "Аккаунт с этой почтой уже есть — войди";
  if (m.includes("rate limit")) return "Слишком много попыток, попробуй через минуту";
  if (m.includes("weak") || m.includes("pwned")) return "Пароль слишком простой, придумай другой";
  if (m.includes("already been registered") || m.includes("email_exists"))
    return "Эта почта уже занята другим аккаунтом";
  if (m.includes("should be different")) return "Новый пароль должен отличаться от старого";
  if (m.includes("reauthentication")) return "Для смены пароля войди в кабинет заново и повтори";
  return "Не получилось, попробуй ещё раз";
}

export async function signUp(email: string, password: string): Promise<AuthResult> {
  const { data, error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
    options: { emailRedirectTo: `${window.location.origin}/cabinet` },
  });
  if (error) return { ok: false, message: translate(error.message) };
  if (!data.session) {
    return { ok: false, message: "Почти готово: открой письмо и подтверди почту, потом войди." };
  }
  return { ok: true };
}

export async function signIn(email: string, password: string): Promise<AuthResult> {
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (error) return { ok: false, message: translate(error.message) };
  return { ok: true };
}

/** Почта вошедшего — ею подписан кабинет. null, если сессии нет. */
export async function currentEmail(): Promise<string | null> {
  const { data } = await supabase.auth.getUser();
  return data.user?.email ?? null;
}

export async function signOut(): Promise<void> {
  await supabase.auth.signOut();
}

/** Минимальные проверки на стороне формы, чтобы не слать заведомо плохие данные. */
export function validate(email: string, password: string): { email?: string; password?: string } {
  const errors: { email?: string; password?: string } = {};
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
    errors.email = "Похоже, в адресе почты опечатка";
  }
  if (password.length < 8) {
    errors.password = "Пароль от 8 символов";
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
export async function changeEmail(email: string): Promise<AuthResult> {
  const { error } = await supabase.auth.updateUser(
    { email: email.trim() },
    { emailRedirectTo: `${window.location.origin}/cabinet?settings=email` },
  );
  if (error) return { ok: false, message: translate(error.message) };
  return { ok: true };
}

/**
 * Смена пароля. Если пароль у аккаунта уже есть, сначала проверяем текущий:
 * входим им заново по текущей почте, и только потом меняем.
 */
export async function changePassword(
  currentPassword: string | null,
  nextPassword: string,
): Promise<AuthResult> {
  if (currentPassword !== null) {
    const email = await currentEmail();
    if (!email) return { ok: false, message: "Сессия закончилась, войди ещё раз" };
    const { error: authError } = await supabase.auth.signInWithPassword({
      email,
      password: currentPassword,
    });
    if (authError) {
      const m = authError.message.toLowerCase();
      return {
        ok: false,
        message: m.includes("invalid login")
          ? "Текущий пароль не подходит. Если пароля не было или ты его забыл, сбрось его по почте."
          : translate(authError.message),
      };
    }
  }
  const { error } = await supabase.auth.updateUser({ password: nextPassword });
  if (error) return { ok: false, message: translate(error.message) };
  return { ok: true };
}

/** Ссылка для задания пароля без текущего: для входа по ссылке и для забытого пароля. */
export async function sendPasswordReset(): Promise<AuthResult> {
  const email = await currentEmail();
  if (!email) return { ok: false, message: "Сессия закончилась, войди ещё раз" };
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}/cabinet?settings=password`,
  });
  if (error) return { ok: false, message: translate(error.message) };
  return { ok: true };
}
