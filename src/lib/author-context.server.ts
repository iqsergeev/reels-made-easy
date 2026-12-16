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
    return (await loadSelectedInstagramContext(db, { ...req, accountId: req.accountId }))?.author ?? null;
  } catch {
    return null;
  }
}

/** Owner and current link first, then the exact completed report. Other editors may
 * intentionally use archived reports; only Production text passes a freshness cutoff. */
export async function loadSelectedInstagramContext(
  db: SupabaseClient,
  req: AuthorContextInput & { accountId: string },
  freshness?: { now: () => number; maxAge: number },
): Promise<{ handle: string; author: AuthorContext | null } | null> {
  const key = authorScopeKey(req);
  if (!key) return null;
  try {
    // Анализ остаётся после отключения. Проверяем ещё и действующую связь, не подбираем по нику.
    const link = await db
      .from("social_accounts")
      .select("user_id,platform,zernio_account_id,username")
      .eq("user_id", req.userId)
      .eq("platform", "instagram")
      .eq("zernio_account_id", req.accountId)
      .maybeSingle();
    if (link.error) return null;
    let username: unknown;
    if (link.data) {
      if (
        link.data["user_id"] !== req.userId ||
        link.data["platform"] !== "instagram" ||
        link.data["zernio_account_id"] !== req.accountId
      )
        return null;
      username = link.data["username"];
    } else {
      const primary = await db
        .from("profiles")
        .select("user_id,zernio_account_id,instagram_username")
        .eq("user_id", req.userId)
        .eq("zernio_account_id", req.accountId)
        .maybeSingle();
      if (
        primary.error ||
        primary.data?.["user_id"] !== req.userId ||
        primary.data?.["zernio_account_id"] !== req.accountId
      )
        return null;
      username = primary.data["instagram_username"];
    }
    const handle = typeof username === "string" ? username.trim().replace(/^@+/, "") : "";
    const { data, error } = await db
      .from("account_analyses")
      .select("user_id,account_key,status,analyzed_at,brand_profile")
      .eq("user_id", req.userId)
      .eq("account_key", key)
      .eq("status", "completed")
      .maybeSingle();
    const age = freshness ? freshness.now() - Date.parse(data?.["analyzed_at"] ?? "") : 0;
    const author = error || (freshness && !(age >= 0 && age <= freshness.maxAge))
      ? null
      : buildAuthorContext(req, { analysis: data });
    return { handle: /^[A-Za-z0-9._]{1,30}$/.test(handle) ? handle : "", author };
  } catch {
    return null;
  }
}
