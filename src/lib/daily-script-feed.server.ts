import type { SupabaseClient } from "@supabase/supabase-js";
import { authorScopeKey, type AuthorScope } from "./author-context";
import { loadDailyScriptContext } from "./daily-script-context.server";
import { dailyChange, dailyChoice, type DailyChange, type DailyFeed } from "./daily-script-feed";
import { presentDailyScripts } from "./daily-scripts";

type Gate = (userId: string) => Promise<"subscription" | "not_configured" | null>;
// Chat access and a chat API key do not mean the independent daily scheduler is
// deployed or that its cost has been approved. The mounted stage is read-only
// apart from opt-out until we wire a real daily-specific admission adapter.
export const stagedDailyScriptGate: Gate = async () => "not_configured";
async function availability(
  db: SupabaseClient,
  scope: AuthorScope,
  gate: Gate,
): Promise<DailyFeed["availability"]> {
  const ctx = await loadDailyScriptContext(db, {
    ...scope,
    format: "script",
    purpose: "daily",
    lang: "ru",
  });
  if (!ctx) return "needs_profile";
  if (process.env["XREELS_DAILY_SCRIPTS"] !== "true") return "paused";
  const block = await gate(scope.userId);
  return block === "subscription" ? "subscription" : block ? "paused" : "ready";
}

function storedScripts(raw: unknown, count: number) {
  if (!Array.isArray(raw) || raw.length !== count) return null;
  const scripts = raw.map((item) => {
    if (typeof item?.script !== "string" || item.script.length > 3000) return null;
    const [hook, ...beats] = item.script.split("\n");
    return hook === item.hook ? { title: item.title, hook, beats } : null;
  });
  return presentDailyScripts({ scripts }, count);
}

/** Используем RLS-клиент, проверяем границы ещё раз. В браузер не отдаём текст памяти. */
export async function readDailyFeed(
  db: SupabaseClient,
  scope: AuthorScope,
  gate: Gate,
): Promise<DailyFeed | null> {
  const key = authorScopeKey(scope);
  if (!key) return null;
  const access = await availability(db, scope, gate);
  const saved = await db
    .from("daily_script_settings")
    .select("user_id,account_key,enabled,daily_count,time_zone,lang,selected_topics,source_mode")
    .eq("user_id", scope.userId)
    .eq("account_key", key)
    .maybeSingle();
  if (saved.error) return null;
  const row = saved.data;
  let settings: DailyFeed["settings"] = null;
  if (row) {
    if (
      row["user_id"] !== scope.userId ||
      row["account_key"] !== key ||
      typeof row["enabled"] !== "boolean"
    )
      return null;
    const prefs = dailyChoice.safeParse({
      count: row["daily_count"],
      timeZone: row["time_zone"],
      lang: row["lang"],
      topics: row["selected_topics"],
      sourceMode: row["source_mode"],
    });
    if (!prefs.success) return null;
    settings = { ...prefs.data, enabled: row["enabled"] };
  }
  const days: DailyFeed["days"] = [];
  if (access !== "needs_profile") {
    const rows = await db
      .from("daily_script_batches")
      .select("user_id,account_key,local_day,daily_count,scripts")
      .eq("user_id", scope.userId)
      .eq("account_key", key)
      .not("scripts", "is", null)
      .order("local_day", { ascending: false })
      .limit(7);
    if (rows.error) return null;
    for (const batch of rows.data ?? []) {
      if (
        batch["user_id"] !== scope.userId ||
        batch["account_key"] !== key ||
        !/^\d{4}-\d{2}-\d{2}$/u.test(batch["local_day"])
      )
        continue;
      const scripts = storedScripts(batch["scripts"], batch["daily_count"]);
      if (scripts) days.push({ day: batch["local_day"], scripts });
    }
  }
  return { availability: access, settings, days };
}

/** Отключение не зависит от оплаты, доступности модели или актуальности профиля. */
export async function changeDailySettings(
  db: SupabaseClient,
  admin: SupabaseClient,
  userId: string,
  request: DailyChange,
  gate: Gate,
): Promise<boolean> {
  const parsed = dailyChange.safeParse(request);
  if (!parsed.success) return false;
  const choice = parsed.data;
  const scope = { userId, accountId: choice.accountId };
  const key = authorScopeKey(scope);
  if (!key) return false;
  if (choice.enabled && (await availability(db, scope, gate)) !== "ready") return false;
  const table = admin.from("daily_script_settings");
  const mutation = choice.enabled
    ? table.upsert(
        {
          user_id: userId,
          account_key: key,
          enabled: true,
          daily_count: choice.count,
          time_zone: choice.timeZone,
          lang: choice.lang,
          selected_topics: choice.topics,
          source_mode: choice.sourceMode,
        },
        { onConflict: "user_id,account_key" },
      )
    : table.update({ enabled: false }).eq("user_id", userId).eq("account_key", key);
  const { data, error } = await mutation.select("user_id,account_key,enabled").single();
  return (
    !error &&
    data?.["user_id"] === userId &&
    data["account_key"] === key &&
    data["enabled"] === choice.enabled
  );
}
