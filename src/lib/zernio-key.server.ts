/**
 * Выбор ключа Zernio для пользователя (только сервер).
 * Каждый, включая админов, - только свой ключ из Supabase Vault
 * (функции zernio_key_*, доступны только service_role). Ключ нигде не логируем и не отдаём в браузер.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  cleanZernioKey,
  looksLikeZernioKey,
  pickZernioKey,
  type ZernioKeyError,
  type ZernioKeySource,
} from "./zernio-key";

type Db = SupabaseClient;

async function adminDb(): Promise<Db> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as Db;
}

/** Ключ пользователя из Vault. Нет ключа или ошибка чтения - null. */
export async function loadUserZernioKey(userId: string, db?: Db): Promise<string | null> {
  const admin = db ?? (await adminDb());
  const { data, error } = await admin.rpc("zernio_key_get", { p_user: userId });
  if (error) {
    console.error("zernio key read failed", error.code ?? "error");
    return null;
  }
  return typeof data === "string" && data ? data : null;
}

/** Какой ключ у пользователя и откуда: только свой (у админов тоже), общий ключ сайта не берётся. */
export async function zernioKeyFor(
  userId: string,
  db?: Db,
): Promise<{ key: string | null; source: ZernioKeySource }> {
  const admin = db ?? (await adminDb());
  const userKey = await loadUserZernioKey(userId, admin);
  return pickZernioKey({ userKey });
}

/** Ключ для пользователя или undefined (нет ключа - вызывающий пропускает работу с понятным статусом). */
export async function zernioKeyOf(userId: string, db?: Db): Promise<string | undefined> {
  return (await zernioKeyFor(userId, db)).key ?? undefined;
}

/** Статус для кабинета: без самого ключа. */
export async function zernioKeyStatus(
  userId: string,
): Promise<{ source: ZernioKeySource; last4: string | null }> {
  const admin = await adminDb();
  const { data } = await admin.from("zernio_user_keys").select("last4").eq("user_id", userId).maybeSingle();
  const last4 = (data as { last4?: string } | null)?.last4 ?? null;
  return last4 ? { source: "user", last4 } : { source: "none", last4: null };
}

/** Проверка ключа запросом к Zernio API (список профилей этого аккаунта). */
export async function checkZernioKey(key: string): Promise<{ ok: true } | { ok: false; error: ZernioKeyError }> {
  try {
    const res = await fetch("https://zernio.com/api/v1/profiles", {
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 200) return { ok: true };
    if (res.status === 401) return { ok: false, error: "invalid" };
    if (res.status === 403) return { ok: false, error: "forbidden" };
    return { ok: false, error: "unreachable" };
  } catch {
    return { ok: false, error: "unreachable" };
  }
}

/**
 * Сохранить свой ключ: форма, проверка запросом к Zernio, шифрованное хранение в Vault.
 * Админы сохраняют свой ключ так же, как все остальные.
 */
export async function saveUserZernioKey(
  userId: string,
  raw: string,
): Promise<{ ok: true; last4: string } | { ok: false; error: ZernioKeyError }> {
  const admin = await adminDb();
  const key = cleanZernioKey(raw);
  if (!looksLikeZernioKey(key)) return { ok: false, error: "bad_format" };
  const checked = await checkZernioKey(key);
  if (!checked.ok) return checked;
  const previous = await loadUserZernioKey(userId, admin);
  const { data, error } = await admin.rpc("zernio_key_set", { p_user: userId, p_key: key });
  if (error || typeof data !== "string") {
    console.error("zernio key save failed", error?.code ?? "error");
    return { ok: false, error: "unreachable" };
  }
  // Ключ другого аккаунта Zernio: прежний профиль и аккаунты принадлежали не ему, указатель на профиль сбрасываем
  // (сами данные не удаляем, профиль в новом аккаунте найдём или создадим при подключении).
  if (previous !== key) await admin.from("profiles").update({ zernio_profile_id: null }).eq("user_id", userId);
  return { ok: true, last4: data };
}

/** Удалить свой ключ (из Vault и таблицы). Данные пользователя в базе остаются. */
export async function removeUserZernioKey(userId: string): Promise<{ ok: boolean }> {
  const admin = await adminDb();
  const { error } = await admin.rpc("zernio_key_delete", { p_user: userId });
  if (error) {
    console.error("zernio key delete failed", error.code ?? "error");
    return { ok: false };
  }
  await admin.from("profiles").update({ zernio_profile_id: null }).eq("user_id", userId);
  return { ok: true };
}
