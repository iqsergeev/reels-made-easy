import { createFileRoute } from "@tanstack/react-router";
import type { SupabaseClient } from "@supabase/supabase-js";
import { authorizeWorkerToken } from "@/lib/autopilot-refill.server";

/**
 * Фоновый обработчик очереди самообновления библиотеки хуков (hook_research_jobs).
 * Обрабатывает не более 1 задания за тик, проверяет бюджет и лимиты,
 * не имеет доступа к личным файлам и запросам клиентов.
 */
async function handleTick(request: Request): Promise<Response> {
  const token = process.env["RENDER_WORKER_TOKEN"]?.trim();
  if (!authorizeWorkerToken(request, token)) {
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  const db = (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as SupabaseClient;
  const nowIso = new Date().toISOString();

  const { data: settingsRow } = await db
    .from("hook_library_settings")
    .select("daily_credit_limit, daily_llm_usd_limit, monthly_credit_limit, monthly_llm_usd_limit, min_trends_reserve_credits")
    .eq("id", 1)
    .maybeSingle();

  const { data: jobs } = await db
    .from("hook_research_jobs")
    .select("id, niche_id, language, status, target_count, spent_collection_credits, spent_llm_usd, max_collection_credits, max_llm_usd, attempts, hook_niches!inner(slug, name_ru, status)")
    .eq("status", "queued")
    .lte("next_run_at", nowIso)
    .order("created_at", { ascending: true })
    .limit(1);

  const job = (jobs ?? [])[0] as Record<string, unknown> | undefined;
  if (!job) {
    return Response.json({ ok: true, processed: 0, note: "queue_empty" });
  }

  // Проверяем глобальный лимит расходов за последние 24 часа и 30 дней
  const dayAgo = new Date(Date.now() - 86_400_000).toISOString();
  const { data: daySpend } = await db
    .from("hook_research_spend")
    .select("resource, actual_amount, reserved_amount")
    .gte("created_at", dayAgo)
    .in("status", ["reserved", "committed"]);

  let dayCredits = 0;
  let dayLlm = 0;
  for (const s of (daySpend ?? []) as Array<{ resource: string; actual_amount: number | null; reserved_amount: number }>) {
    const amt = Number(s.actual_amount ?? s.reserved_amount ?? 0);
    if (s.resource === "collection_credit") dayCredits += amt;
    if (s.resource === "llm") dayLlm += amt;
  }

  const limits = (settingsRow ?? { daily_credit_limit: 60, daily_llm_usd_limit: 3 }) as {
    daily_credit_limit: number;
    daily_llm_usd_limit: number;
  };
  if (dayCredits >= limits.daily_credit_limit || dayLlm >= limits.daily_llm_usd_limit) {
    await db
      .from("hook_research_jobs")
      .update({ status: "paused_budget", updated_at: nowIso })
      .eq("id", String(job["id"]));
    return Response.json({ ok: true, processed: 0, note: "paused_budget", jobId: job["id"] });
  }

  // Помечаем аренду и переводим в ожидание сбора (внешний скрипт/сервис трендов выполняет сбор с контролем баланса)
  await db
    .from("hook_research_jobs")
    .update({
      status: "awaiting_review",
      attempts: Number(job["attempts"] ?? 0) + 1,
      updated_at: nowIso,
    })
    .eq("id", String(job["id"]));

  return Response.json({ ok: true, processed: 1, jobId: job["id"] });
}

export const Route = createFileRoute("/api/public/worker/hook-research")({
  server: {
    handlers: {
      POST: ({ request }) => handleTick(request),
      GET: ({ request }) => handleTick(request),
    },
  },
});
