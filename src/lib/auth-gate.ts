/**
 * Решение «пускать ли в кабинет» для клиентской защиты маршрутов.
 *
 * Раньше защита звала только getUser() и при любом `user: null` отправляла на
 * вход. Но getUser() возвращает `user: null` и при сетевом сбое, таймауте или
 * 5xx/429 от Supabase Auth — сессия в браузере при этом остаётся живой. Человека
 * выкидывало на экран входа «на ровном месте», например после перезагрузки
 * кабинета кнопкой «Режим теста» на плохой связи.
 *
 * Теперь на вход отправляем только когда сессии точно нет: её нет в браузере
 * или Supabase прямо ответил, что сессия/пользователь недействительны.
 * Данные всё равно защищает сервер (RLS и проверка токена в серверных функциях).
 */
import {
  isAuthApiError,
  isAuthRetryableFetchError,
  isAuthSessionMissingError,
  type AuthError,
  type Session,
  type User,
} from "@supabase/supabase-js";

import { getAuthUser } from "./auth-user";

export type AuthGate = "in" | "out";

/** Минимум клиента Supabase, нужный защите (удобно подменять в тестах). */
export type AuthGateClient = {
  auth: {
    getSession: () => Promise<{
      data: { session: Session | null };
      error: AuthError | null;
    }>;
    getUser: () => Promise<{
      data: { user: User | null };
      error: AuthError | null;
    }>;
  };
};

/** Ошибка, после которой сессию точно считаем закончившейся. */
export function isDefinitiveSignOut(error: unknown): boolean {
  if (!error) return false;
  if (isAuthSessionMissingError(error)) return true;
  if (isAuthRetryableFetchError(error)) return false;
  if (isAuthApiError(error)) {
    // 401/403 — токен отозван, сессия удалена или пользователь не найден.
    // 429 и 5xx — временные сбои, сессия может быть в порядке.
    return error.status === 401 || error.status === 403 || error.status === 404;
  }
  return false;
}

/**
 * Обновление токена не удалось окончательно: refresh-токен отозван, уже
 * использован или не найден (Supabase отвечает 400) — как и 401/403/404.
 */
export function isDefinitiveRefreshFailure(error: unknown): boolean {
  if (isDefinitiveSignOut(error)) return true;
  return isAuthApiError(error) && error.status === 400;
}

export async function resolveAuthGate(client: AuthGateClient): Promise<AuthGate> {
  let sessionResult: Awaited<ReturnType<AuthGateClient["auth"]["getSession"]>>;
  try {
    sessionResult = await client.auth.getSession();
  } catch {
    // Неожиданный сбой хранилища/сети: не выкидываем, кабинет сам покажет ошибку загрузки.
    return "in";
  }
  const { session } = sessionResult.data;
  if (!session) {
    // Нет сессии без ошибки — человек не вошёл. Ошибка обновления токена:
    // выкидываем только если она окончательная (refresh-токен отозван и т.п.).
    if (!sessionResult.error) return "out";
    return isDefinitiveRefreshFailure(sessionResult.error) ? "out" : "in";
  }

  try {
    const { data, error } = await getAuthUser(client);
    if (data.user) return "in";
    return isDefinitiveSignOut(error) ? "out" : "in";
  } catch {
    return "in";
  }
}
