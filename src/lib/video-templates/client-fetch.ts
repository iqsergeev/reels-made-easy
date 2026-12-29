/** Запрос к API видео-шаблонов с токеном текущего пользователя. */
export async function templateFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  try {
    const { supabase } = await import("@/integrations/supabase/client");
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (token) headers.set("Authorization", `Bearer ${token}`);
  } catch {
    // Без сессии сервер ответит 401, интерфейс покажет ошибку.
  }
  return fetch(url, { ...init, headers, credentials: "include" });
}
