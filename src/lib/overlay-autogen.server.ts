import type { SupabaseClient } from "@supabase/supabase-js";
import { authorizeWorkerToken, placeAutopilotReadyOutputs } from "./autopilot-refill.server";
import { overlayAutogenDailyLimit, type OverlayPlanTier } from "./plan-limit";
import {
  countTodayAutogenRuns,
  generateScenarioScriptForUser,
  loadScenarioAuthorContext,
  OVERLAYS_BUCKET,
  resolveUserOverlayTier,
  type UserOverlayRow,
} from "./overlays.server";
import { REACH_SOURCE_BUCKET } from "./reach-section";
import { chatBackingPath } from "./podlozhka-project";
import { cleanDraftPatch } from "./workshop-drafts";

export type OverlayAutogenSummary = {
  ok: true;
  date: string;
  processedUsers: number;
  createdCount: number;
  autopilotScheduled: number;
  skipped: number;
};

/** Чистый расчёт оставшейся дневной квоты автосоздания на один тик cron. */
export function planAutogenQuota(args: {
  tier: OverlayPlanTier;
  doneToday: number;
  maxPerTick?: number;
}): number {
  const daily = overlayAutogenDailyLimit(args.tier);
  const remaining = Math.max(0, daily - Math.max(0, args.doneToday));
  const cap = args.maxPerTick ?? daily;
  return Math.min(remaining, Math.max(0, cap));
}

/** Выбирает до limit наименее недавно использованных подложек, ещё не участвовавших сегодня. */
export function pickLruOverlaysForToday<T extends { id: string; last_used_at: string | null }>(
  overlays: readonly T[],
  usedOverlayIdsToday: ReadonlySet<string>,
  limit: number,
): T[] {
  if (limit <= 0) return [];
  return [...overlays]
    .filter((o) => !usedOverlayIdsToday.has(o.id))
    .sort((a, b) => {
      if (!a.last_used_at && !b.last_used_at) return 0;
      if (!a.last_used_at) return -1;
      if (!b.last_used_at) return 1;
      return Date.parse(a.last_used_at) - Date.parse(b.last_used_at);
    })
    .slice(0, limit);
}

export async function runOverlayAutogenBatch(opts?: {
  db?: SupabaseClient;
  utcDateKey?: string;
  maxUsers?: number;
  maxPerUserPerTick?: number;
}): Promise<OverlayAutogenSummary> {
  const db = opts?.db ?? ((await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as SupabaseClient);
  const dateKey = opts?.utcDateKey ?? new Date().toISOString().slice(0, 10);
  const maxUsers = opts?.maxUsers ?? 25;
  const nowIso = new Date().toISOString();

  const { data: profiles } = await db
    .from("profiles")
    .select("user_id, autopilot_enabled")
    .in("subscription_status", ["active", "cancelled"])
    .gt("subscription_expires_at", nowIso)
    .limit(maxUsers);

  let processedUsers = 0;
  let createdCount = 0;
  let autopilotScheduled = 0;
  let skipped = 0;

  for (const row of (profiles ?? []) as { user_id: string; autopilot_enabled?: boolean | null }[]) {
    const userId = row.user_id;
    const tier = await resolveUserOverlayTier(db, userId);
    if (tier === "free") {
      skipped++;
      continue;
    }
    processedUsers++;
    const doneToday = await countTodayAutogenRuns(db, userId, dateKey);
    const quota = planAutogenQuota({
      tier,
      doneToday,
      maxPerTick: opts?.maxPerUserPerTick ?? 3,
    });
    if (quota <= 0) {
      skipped++;
      continue;
    }

    const [{ data: overlaysData }, { data: todayRuns }, author] = await Promise.all([
      db
        .from("user_overlays")
        .select("*")
        .eq("user_id", userId)
        .is("deleted_at", null)
        .order("last_used_at", { ascending: true, nullsFirst: true })
        .limit(30),
      db
        .from("overlay_autogen_runs")
        .select("overlay_id")
        .eq("user_id", userId)
        .eq("run_date", dateKey)
        .neq("status", "failed"),
      loadScenarioAuthorContext(db, userId),
    ]);

    const usedToday = new Set<string>(
      ((todayRuns ?? []) as { overlay_id: string | null }[])
        .map((r) => r.overlay_id)
        .filter((id): id is string => Boolean(id)),
    );
    const picked = pickLruOverlaysForToday((overlaysData ?? []) as UserOverlayRow[], usedToday, quota);
    if (picked.length === 0) {
      skipped++;
      continue;
    }

    for (let i = 0; i < picked.length; i++) {
      const overlay = picked[i]!;
      const { script } = await generateScenarioScriptForUser({
        userId,
        author,
        variationSeed: doneToday + i,
      });

      const fileRes = await db.storage.from(OVERLAYS_BUCKET).download(overlay.file_path);
      if (fileRes.error || !fileRes.data) {
        await db.from("overlay_autogen_runs").insert({
          user_id: userId,
          overlay_id: overlay.id,
          run_date: dateKey,
          status: "failed",
          error: "overlay_download_failed",
        });
        continue;
      }

      const targetPath = chatBackingPath(userId, overlay.file_name || "video.mp4", Date.now(), Math.random().toString(36).slice(2, 8));
      const up = await db.storage
        .from(REACH_SOURCE_BUCKET)
        .upload(targetPath, fileRes.data, { contentType: overlay.content_type || "video/mp4", upsert: false });
      if (up.error) continue;

      const { data: draftRow } = await db
        .from("workshop_drafts")
        .insert({
          user_id: userId,
          object_path: targetPath,
          file_name: overlay.file_name || "video.mp4",
          file_size: overlay.file_size ?? fileRes.data.size,
          content_type: overlay.content_type || "video/mp4",
          reel_style: "scenario",
          ...cleanDraftPatch({ hookText: script.onScreen, caption: script.caption }, "scenario"),
        })
        .select("id")
        .single();

      await db.from("overlay_autogen_runs").insert({
        user_id: userId,
        overlay_id: overlay.id,
        reel_id: (draftRow as { id?: string } | null)?.id ?? null,
        run_date: dateKey,
        status: "queued",
      });
      await db
        .from("user_overlays")
        .update({ used_count: (overlay.used_count ?? 0) + 1, last_used_at: new Date().toISOString() })
        .eq("id", overlay.id)
        .eq("user_id", userId);

      createdCount++;
    }

    if (tier === "full" && row.autopilot_enabled) {
      const placed = await placeAutopilotReadyOutputs(userId);
      autopilotScheduled += placed.scheduled;
    }
  }

  return { ok: true, date: dateKey, processedUsers, createdCount, autopilotScheduled, skipped };
}

export async function handleOverlayAutogenRequest(request: Request, token: string | undefined): Promise<Response> {
  if (request.method !== "POST" && request.method !== "GET") {
    return Response.json({ ok: false, error: "method_not_allowed" }, { status: 405, headers: { "Cache-Control": "no-store" } });
  }
  if (!authorizeWorkerToken(request, token)) {
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  try {
    const summary = await runOverlayAutogenBatch();
    return Response.json(summary, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "autogen_failed";
    return Response.json({ ok: false, error: msg }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
