import type { SupabaseClient } from "@supabase/supabase-js";

export type StoredChatAnalysis = { username: string; profile: string };

/** Готовый разбор только выбранного аккаунта этого пользователя. */
export async function loadStoredChatAnalysis(
  userId: string,
  account:
    { id?: string | undefined; platform: string; username?: string | undefined } | null | undefined,
): Promise<StoredChatAnalysis | null> {
  if (!account?.id || account.platform !== "instagram") return null;
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as unknown as SupabaseClient;
    const { data, error } = await db
      .from("account_analyses")
      .select("status,username,brand_profile,analyzed_at")
      .eq("user_id", userId)
      .eq("account_key", "instagram:" + account.id)
      .maybeSingle();
    if (error || !data) return null;
    const profile = typeof data["brand_profile"] === "string" ? data["brand_profile"] : "";
    if (!profile.trim() || !data["analyzed_at"]) return null;
    const username =
      typeof data["username"] === "string" && data["username"]
        ? data["username"]
        : (account.username ?? "");
    return { username: username.replace(/^@/, ""), profile };
  } catch {
    return null;
  }
}
