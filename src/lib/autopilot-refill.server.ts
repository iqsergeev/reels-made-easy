/**
 * Автономное пополнение запаса автопилота и постановка готовых роликов в слоты
 * без открытия кабинета. Вызывается воркером (тот же RENDER_WORKER_TOKEN)
 * и после успешного complete сборки.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { CALENDAR_MAX_REELS, assignCalendarSlots, parsePostingSlots } from "./calendar-slots";
import { isMissingColumn } from "./reel-batches.functions";
import { AUTOPILOT_REFILL_MAX_USERS } from "./autopilot-refill";
import { isAutopilotScriptedOutput } from "./gallery-autopilot";
import type { HookLang } from "./cabinet-content";

type Db = SupabaseClient<Database>;

export type AutopilotPlaceResult = {
  enabled: boolean;
  placed: number;
  scheduled: number;
};

export type AutopilotUserRefill = {
  userId: string;
  queued: number;
  leftover: number;
  placed: number;
  scheduled: number;
  paymentRequired?: boolean | undefined;
  error?: string | undefined;
};

export type AutopilotRefillReport = {
  ok: true;
  users: number;
  queued: number;
  placed: number;
  scheduled: number;
  paymentSkipped: number;
  results: AutopilotUserRefill[];
};

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/** Та же проверка, что у /claim, /complete и остальных адресов воркера. */
export function authorizeWorkerToken(request: Request, token: string | undefined): boolean {
  const supplied = /^Bearer ([^\s]+)$/i.exec(request.headers.get("Authorization") ?? "")?.[1] ?? "";
  const matches = timingSafeEqual(createHash("sha256").update(supplied).digest(), createHash("sha256").update(token ?? "").digest());
  return Boolean(matches && supplied && token);
}

async function hookLangFor(db: Db, userId: string): Promise<HookLang> {
  const { data, error } = await db
    .from("user_backings")
    .select("autopilot_lang")
    .eq("user_id", userId)
    .not("autopilot_lang", "is", null)
    .order("last_used_at", { ascending: false, nullsFirst: false })
    .limit(1);
  if (error && !isMissingColumn(error)) console.error("autopilot refill lang failed", error.message);
  return data?.[0]?.autopilot_lang === "en" ? "en" : "ru";
}

/**
 * Назначает свободные слоты готовым роликам и, если автопилот включён,
 * ставит новые слоты в отложенную публикацию. Не бросает наружу.
 */
export async function placeAutopilotReadyOutputs(userId: string): Promise<AutopilotPlaceResult> {
  const empty: AutopilotPlaceResult = { enabled: false, placed: 0, scheduled: 0 };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { loadAutopilotFlag } = await import("./gallery-autopilot.server");
  const flag = await loadAutopilotFlag(supabaseAdmin, userId);
  if (!flag.available || !flag.enabled) return empty;

  const { data: profile, error: profileError } = await supabaseAdmin
    .from("profiles")
    .select("posting_slots")
    .eq("user_id", userId)
    .maybeSingle();
  if (profileError) {
    console.error("autopilot refill slots failed", profileError.message);
    return { ...empty, enabled: true };
  }
  const postingSlots = parsePostingSlots(profile?.posting_slots);

  const { data: batches, error: batchError } = await supabaseAdmin
    .from("reel_batches")
    .select("id, kind, reel_style")
    .eq("user_id", userId)
    .eq("status", "ready");
  if (batchError) {
    console.error("autopilot refill batches failed", batchError.message);
    return { ...empty, enabled: true };
  }
  const ids = (batches ?? []).map((row) => row.id);
  if (!ids.length) return { enabled: true, placed: 0, scheduled: 0 };

  const { data: outputs, error: outError } = await supabaseAdmin
    .from("reel_batch_outputs")
    .select("id, batch_id, sequence, publish_status, scheduled_for, caption")
    .in("batch_id", ids);
  if (outError) {
    console.error("autopilot refill outputs failed", outError.message);
    return { ...empty, enabled: true };
  }
  // Слоты только подтверждённым сценарным роликам с описанием (не простым и не «Нарезке»).
  const { filterApprovedOutputIds } = await import("./reel-approval");
  const approvedSet = new Set(await filterApprovedOutputIds(supabaseAdmin, (outputs ?? []).map((row) => row.id)));
  const batchMeta = new Map((batches ?? []).map((row) => [row.id, row]));
  const scriptedOutputs = new Set(
    (outputs ?? [])
      .filter((row) => {
        const b = batchMeta.get(row.batch_id);
        return isAutopilotScriptedOutput({
          kind: b?.kind,
          reelStyle: b?.reel_style,
          caption: row.caption,
        });
      })
      .map((row) => row.id),
  );
  const batchOrder = new Map(ids.map((id, i) => [id, i]));
  const ordered = [...(outputs ?? [])].sort((a, b) => {
    const da = batchOrder.get(a.batch_id) ?? 0;
    const dbn = batchOrder.get(b.batch_id) ?? 0;
    return da - dbn || a.sequence - b.sequence;
  });

  // Уже стоящие в календаре ролики передаём, чтобы не занять их слот;
  // новые слоты автопилот отдаёт только подтверждённым сценарным роликам.
  const assigned = assignCalendarSlots(
    ordered
      .filter((row) => Boolean(row.scheduled_for) || (approvedSet.has(row.id) && scriptedOutputs.has(row.id)))
      .map((row) => ({ id: row.id, scheduledFor: row.scheduled_for, publishStatus: row.publish_status })),
    new Date(),
    CALENDAR_MAX_REELS,
    postingSlots,
  );
  const fresh = assigned.filter((slot) => slot.assigned && !slot.movedFrom && scriptedOutputs.has(slot.id));
  const wroteFresh = new Set<string>();
  if (fresh.length) {
    const results = await Promise.all(
      fresh.map((slot) =>
        supabaseAdmin
          .from("reel_batch_outputs")
          .update({ scheduled_for: slot.scheduledFor })
          .eq("id", slot.id)
          .is("scheduled_for", null)
          .select("id"),
      ),
    );
    results.forEach((res, i) => {
      if (res.error) console.error("autopilot refill assign failed", res.error.message);
      else if (res.data?.length) wroteFresh.add(fresh[i]!.id);
    });
  }
  // Пропущенные сценарные ролики (время прошло, а в Zernio они не ушли) переезжают на новый слот.
  const missed = assigned
    .filter((slot) => slot.movedFrom && scriptedOutputs.has(slot.id))
    .map((slot) => ({ id: slot.id, from: slot.movedFrom!, to: slot.scheduledFor }));
  let movedMissed = new Set<string>();
  if (missed.length) {
    const { applyReslotChanges } = await import("./posting-slots.server");
    movedMissed = await applyReslotChanges(missed);
  }

  let scheduled = 0;
  // Переехавший пропущенный ролик тоже ставим в Zernio, иначе он так и кочует по календарю без публикации.
  const toSchedule = [...new Set([...wroteFresh, ...movedMissed])];
  if (toSchedule.length) {
    try {
      const { autoScheduleFreshOutputs } = await import("./auto-schedule.server");
      const result = await autoScheduleFreshOutputs({
        admin: supabaseAdmin,
        userId,
        outputIds: toSchedule,
      });
      scheduled = result.scheduled;
    } catch (error) {
      console.error("autopilot refill auto-schedule failed", error instanceof Error ? error.message : error);
    }
  }
  return { enabled: true, placed: wroteFresh.size, scheduled };
}

/** Собирает одну пачку, если буфер не полный, и расставляет готовые ролики по слотам. */
export async function refillAutopilotUser(userId: string): Promise<AutopilotUserRefill> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { loadAutopilotFlag, loadAutopilotLibrary, loadTomorrowBuffer, runGalleryAutopilot } = await import("./gallery-autopilot.server");
  const flag = await loadAutopilotFlag(supabaseAdmin, userId);
  if (!flag.available || !flag.enabled) {
    return { userId, queued: 0, leftover: 0, placed: 0, scheduled: 0 };
  }
  const { usable } = await loadAutopilotLibrary(supabaseAdmin, userId);
  const buffer = await loadTomorrowBuffer(supabaseAdmin, userId);
  let queued = 0;
  let leftover = 0;
  let paymentRequired: boolean | undefined;
  let error: string | undefined;
  if (buffer.assemble > 0 && usable.length) {
    const run = await runGalleryAutopilot({
      db: supabaseAdmin,
      userId,
      items: usable,
      lang: await hookLangFor(supabaseAdmin, userId),
      resume: true,
      paidOnly: true,
    });
    queued = run.queued;
    leftover = run.leftover;
    paymentRequired = run.paymentRequired;
    error = run.error;
  }
  const { shouldSendLowBackingsReminder, notifyLowBackingsEverywhere } = await import("./backing-low-reminder.server");
  if (shouldSendLowBackingsReminder(usable.length)) {
    await notifyLowBackingsEverywhere(userId, {
      backingsCount: usable.length,
      tomorrowReady: buffer.tomorrowReady,
      tomorrowNeeded: buffer.slotsPerDay,
    });
  }
  const placed = await placeAutopilotReadyOutputs(userId);
  // Слоты, которые уже стоят в календаре, но в Zernio не ушли (сбой постановки
  // или выключение автопилота), refill раньше не повторял - только свежие назначения.
  let scheduled = placed.scheduled;
  try {
    const { scheduleSlottedAutopilotOutputs } = await import("./auto-schedule.server");
    const again = await scheduleSlottedAutopilotOutputs({ admin: supabaseAdmin, userId });
    scheduled += again.scheduled;
  } catch (err) {
    console.error("autopilot refill slotted schedule failed", err instanceof Error ? err.message : err);
  }
  return {
    userId,
    queued,
    leftover,
    placed: placed.placed,
    scheduled,
    ...(paymentRequired ? { paymentRequired: true } : {}),
    ...(error ? { error } : {}),
  };
}

export async function refillAllAutopilotUsers(limit = AUTOPILOT_REFILL_MAX_USERS): Promise<AutopilotRefillReport> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  type AutopilotRow = { user_id?: string | null; autopilot_auto_publish?: boolean | null; autopilot_plan_only?: boolean | null };
  let data: AutopilotRow[] | null = null;
  const listed = await supabaseAdmin
    .from("profiles")
    .select("user_id, gallery_autopilot, autopilot_auto_publish, autopilot_plan_only")
    .eq("gallery_autopilot", true)
    .limit(Math.max(1, Math.min(100, limit)));
  if (listed.error && isMissingColumn(listed.error)) {
    const fallback = await supabaseAdmin
      .from("profiles")
      .select("user_id, gallery_autopilot")
      .eq("gallery_autopilot", true)
      .limit(Math.max(1, Math.min(100, limit)));
    if (fallback.error) {
      if (isMissingColumn(fallback.error)) return { ok: true, users: 0, queued: 0, placed: 0, scheduled: 0, paymentSkipped: 0, results: [] };
      console.error("autopilot refill list failed", fallback.error.message);
      throw new Error("Could not list autopilot users");
    }
    data = (fallback.data ?? []) as unknown as AutopilotRow[];
  } else if (listed.error) {
    console.error("autopilot refill list failed", listed.error.message);
    throw new Error("Could not list autopilot users");
  } else {
    data = (listed.data ?? []) as unknown as AutopilotRow[];
  }
  const results: AutopilotUserRefill[] = [];
  for (const row of data ?? []) {
    if (!row.user_id) continue;
    // «Только в медиаплан» (0095): сборка и слоты работают и без отметки автовыкладки, в Zernio такие ролики не уходят (autopilotAllowsPublishing).
    if (row.autopilot_auto_publish === false && row.autopilot_plan_only !== true) continue;
    try {
      results.push(await refillAutopilotUser(row.user_id));
    } catch (err) {
      console.error("autopilot refill user failed", row.user_id, err instanceof Error ? err.message : err);
      results.push({ userId: row.user_id, queued: 0, leftover: 0, placed: 0, scheduled: 0, error: "refill_failed" });
    }
  }
  return {
    ok: true,
    users: results.length,
    queued: results.reduce((sum, row) => sum + row.queued, 0),
    placed: results.reduce((sum, row) => sum + row.placed, 0),
    scheduled: results.reduce((sum, row) => sum + row.scheduled, 0),
    paymentSkipped: results.filter((row) => row.paymentRequired).length,
    results,
  };
}

export async function handleAutopilotRefillRequest(request: Request, token: string | undefined): Promise<Response> {
  if (!authorizeWorkerToken(request, token)) return json({ error: "Unauthorized" }, 401);
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const report = await refillAllAutopilotUsers();
    // Ключ Zernio для каждого человека свой, у админов тоже (нет ключа - пропуск).
    const { zernioKeyOf: zernioKeyForUser } = await import("./zernio-key.server");
    // «Кодовые слова»: напоминания и допсообщения по тому же расписанию воркера. Автопилот не трогает.
    let keywordBots: unknown = null;
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { runKeywordBotFollowups } = await import("./keyword-bots.server");
      keywordBots = await runKeywordBotFollowups(supabaseAdmin as unknown as Parameters<typeof runKeywordBotFollowups>[0], zernioKeyForUser);
    } catch (error) {
      console.error("keyword bot followups failed", error instanceof Error ? error.message.slice(0, 120) : "unknown");
    }
    // «Статистика»: фоновый сбор просмотров и комментариев (строки старше часа), тем же расписанием воркера.
    let stats: unknown = null;
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { collectAllStats } = await import("./stats.server");
      stats = await collectAllStats({
        admin: supabaseAdmin as unknown as Parameters<typeof collectAllStats>[0]["admin"],
        key: zernioKeyForUser,
      });
    } catch (error) {
      console.error("stats collect failed", error instanceof Error ? error.message.slice(0, 120) : "unknown");
    }
    // Автопубликация запланированных каруселей из Медиаплана и синхронизация статусов.
    let carousels: unknown = null;
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { autopilotPublishScheduledCarousels } = await import("./carousel-publish.server");
      carousels = await autopilotPublishScheduledCarousels(
        supabaseAdmin as unknown as Parameters<typeof autopilotPublishScheduledCarousels>[0],
      );
    } catch (error) {
      console.error("carousel autopilot publish failed", error instanceof Error ? error.message.slice(0, 120) : "unknown");
    }
    return json({ ...report, keywordBots, stats, carousels });
  } catch (error) {
    console.error("autopilot refill failed", error instanceof Error ? error.message : error);
    return json({ error: "Worker operation failed" }, 500);
  }
}
