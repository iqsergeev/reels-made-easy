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
