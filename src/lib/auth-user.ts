/**
 * Один запрос «кто вошёл» (auth/v1/user) на загрузку кабинета вместо шести.
 * Раньше защита маршрута, почта в шапке, тариф, realtime и панель теста звали getUser() каждый сам.
 * Теперь первый вызов делает запрос, остальные в течение AUTH_USER_TTL_MS берут тот же ответ.
 * Неудачный ответ (нет пользователя, сбой сети) не кэшируем; вход, выход и смена почты сбрасывают кэш.
 */
import type { AuthError, User } from "@supabase/supabase-js";

type UserResponse = { data: { user: User | null }; error: AuthError | null };
export type AuthUserClient = {
  auth: {
    getUser: () => Promise<UserResponse>;
    onAuthStateChange?: (cb: (event: string) => void) => unknown;
  };
};

export const AUTH_USER_TTL_MS = 60_000;

const cache = new WeakMap<object, { at: number; promise: Promise<UserResponse> }>();
const watched = new WeakSet<object>();
const RESET_EVENTS = new Set(["SIGNED_IN", "SIGNED_OUT", "USER_UPDATED", "PASSWORD_RECOVERY"]);

function watch(client: AuthUserClient) {
  if (watched.has(client)) return;
  watched.add(client);
  try {
    client.auth.onAuthStateChange?.((event) => {
      if (RESET_EVENTS.has(event)) cache.delete(client);
    });
  } catch {
    // Без подписки кэш просто живёт до AUTH_USER_TTL_MS.
  }
}

export function getAuthUser(
  client: AuthUserClient,
  opts: { fresh?: boolean; now?: number } = {},
): Promise<UserResponse> {
  const now = opts.now ?? Date.now();
  watch(client);
  const hit = cache.get(client);
  if (!opts.fresh && hit && now - hit.at >= 0 && now - hit.at < AUTH_USER_TTL_MS)
    return hit.promise;
  const promise = client.auth.getUser();
  cache.set(client, { at: now, promise });
  const drop = () => {
    if (cache.get(client)?.promise === promise) cache.delete(client);
  };
  promise.then((res) => {
    if (!res?.data?.user || res.error) drop();
  }, drop);
  return promise;
}

export function forgetAuthUser(client: AuthUserClient) {
  cache.delete(client);
}
