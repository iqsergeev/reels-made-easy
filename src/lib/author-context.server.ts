import type { SupabaseClient } from "@supabase/supabase-js";
import {
  authorScopeKey,
  buildAuthorContext,
  type AuthorContextInput,
  type AuthorContext,
} from "./author-context";

/** Только на сервере: userId из проверенной сессии / серверной подписки, не из тела запроса.
 * Сбой или неподходящий аккаунт = нет контекста. Не пробуем запасные аккаунты. */
export async function loadAuthorContext(
  db: SupabaseClient,
  req: AuthorContextInput,
): Promise<AuthorContext | null> {
  const key = authorScopeKey(req);
  if (!key) return null;
  try {
    if (req.accountId === null) {
      const { data, error } = await db
        .from("author_profiles")
        .select("user_id,status,confirmed_at,profile,memory_portrait,memory_portrait_at")
        .eq("user_id", req.userId)
        .eq("status", "confirmed")
        .maybeSingle();
      return error ? null : buildAuthorContext(req, { author: data });
    }
    // Анализ остаётся после отключения. Проверяем ещё и действующую связь, не подбираем по нику.
    const link = await db
      .from("social_accounts")
      .select("user_id,platform,zernio_account_id")
      .eq("user_id", req.userId)
      .eq("platform", "instagram")
      .eq("zernio_account_id", req.accountId)
      .maybeSingle();
    if (link.error) return null;
    if (link.data) {
      if (
        link.data["user_id"] !== req.userId ||
        link.data["platform"] !== "instagram" ||
        link.data["zernio_account_id"] !== req.accountId
      )
        return null;
    } else {
      const primary = await db
        .from("profiles")
        .select("user_id,zernio_account_id")
        .eq("user_id", req.userId)
        .eq("zernio_account_id", req.accountId)
        .maybeSingle();
      if (
        primary.error ||
        primary.data?.["user_id"] !== req.userId ||
        primary.data?.["zernio_account_id"] !== req.accountId
      )
        return null;
    }
    const { data, error } = await db
      .from("account_analyses")
      .select("user_id,account_key,status,analyzed_at,brand_profile")
      .eq("user_id", req.userId)
      .eq("account_key", key)
      .eq("status", "completed")
      .maybeSingle();
    return error ? null : buildAuthorContext(req, { analysis: data });
  } catch {
    return null;
  }
}
