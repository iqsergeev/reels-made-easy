import type { SupabaseClient } from "@supabase/supabase-js";
import { authorScopeKey, type AuthorScope } from "./author-context";
import { loadDailyScriptContext } from "./daily-script-context.server";
import {
  dailyBatchKey,
  dailyPrompt,
  planDailyScripts,
  presentDailyScripts,
  type DailyScript,
} from "./daily-scripts";

type DailyDependencies = {
  /** Только проверка тарифа и согласия, без списаний. */
  authorize: (scope: AuthorScope, count: number) => Promise<boolean>;
  /** Ключ только для внутренней дедупликации, не отправлять его в промпт. */
  generate: (prompt: ReturnType<typeof dailyPrompt>, key: string) => Promise<unknown>;
};
type DailyResult =
  | {
      state:
        | "disabled"
        | "invalid"
        | "needs_profile"
        | "denied"
        | "already_claimed"
        | "failed"
        | "needs_review";
    }
  | { state: "ready"; day: string; scripts: DailyScript[] };

/**
 * Серверная точка входа для будущего воркера. Никакого cron, платежей и внешней рассылки.
 * Одна подтверждённая настройка = один владелец и явно выбранный аккаунт или «Без аккаунта».
 * Источник scope - серверная сессия или запись настроек, никогда не тело клиентского запроса.
 */
export async function runDailyScripts(
  db: SupabaseClient,
  scope: AuthorScope,
  deps: DailyDependencies,
): Promise<DailyResult> {
  if (process.env["XREELS_DAILY_SCRIPTS"] !== "true") return { state: "disabled" };
  const key = authorScopeKey(scope);
  if (!key) return { state: "invalid" };
  let claimed = false;
  try {
    const saved = await db
      .from("daily_script_settings")
      .select("user_id,account_key,enabled,daily_count,time_zone,lang")
      .eq("user_id", scope.userId)
      .eq("account_key", key)
      .maybeSingle();
    if (saved.error) return { state: "failed" };
    if (saved.data?.["enabled"] !== true) return { state: "disabled" };
    const p = planDailyScripts(scope, saved.data, new Date());
    if (!p) return { state: "invalid" };
    if (!(await deps.authorize(scope, p.daily_count))) return { state: "denied" };
    const context = await loadDailyScriptContext(db, {
      ...scope,
      format: "script",
      purpose: "daily",
      lang: p.lang,
    });
    if (!context) return { state: "needs_profile" };
    // INSERT с уникальностью по владельцу, аккаунту и местному дню ДО вызова генератора.
    const claim = await db.from("daily_script_batches").insert(p).select("id").single();
    if (claim.error?.code === "23505") return { state: "already_claimed" };
    if (claim.error || !claim.data?.["id"]) return { state: "failed" };
    claimed = true;
    const raw = await deps.generate(dailyPrompt(p, context), dailyBatchKey(p));
    const scripts = presentDailyScripts(raw, p.daily_count);
    if (!scripts) return { state: "needs_review" };
    // Проверяем, что подключение и память не отозваны/изменены, пока шла генерация.
    const current = await loadDailyScriptContext(db, {
      ...scope,
      format: "script",
      purpose: "daily",
      lang: p.lang,
    });
    if (current?.input !== context.input) return { state: "needs_review" };
    const done = await db
      .from("daily_script_batches")
      .update({ scripts })
      .eq("id", claim.data["id"])
      .eq("user_id", scope.userId)
      .eq("account_key", key)
      .eq("local_day", p.local_day)
      .is("scripts", null)
      .select("id")
      .single();
    if (done.error || done.data?.["id"] !== claim.data["id"]) return { state: "needs_review" };
    return { state: "ready", day: p.local_day, scripts };
  } catch {
    // Не делаем второй потенциально платный вызов после тайм-аута или неопределённого результата.
    return { state: claimed ? "needs_review" : "failed" };
  }
}
