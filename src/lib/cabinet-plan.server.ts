/**
 * Расстановка календаря, которую раньше делала каждая загрузка кабинета (getCabinetState - GET с записью).
 * Теперь getCabinetState только читает, а это вызывается отдельно: из кабинета в фоне (planCabinetCalendar,
 * с ограничением частоты) и после «Подтвердить». Автопостинг по расписанию от кабинета не зависит:
 * воркер раз в ~20 минут зовёт /api/public/worker/autopilot-refill, а complete сборки - placeAutopilotReadyOutputs.
 *
 * Что делает (как раньше в getCabinetState, порядок тот же):
 * 1. Слоты по умолчанию сменились с 07:00/14:00/19:00 на 09:00/13:00/18:00 - будущие неотправленные ролики со старой сетки переносим.
 * 2. Подтверждённым роликам без слота - ближайшие свободные слоты (только при включённом автопилоте; до 0061 - всем).
 * 3. Пропущенные (время прошло, не ушли) - на новый слот.
 * 4. Автопилот включён и подписка активна: свежие и переехавшие слоты - в отложенную публикацию,
 *    плюс повтор для слотов, где пост не создался (не чаще SLOTTED_RETRY_MS на человека).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  CALENDAR_MAX_REELS,
  DEFAULT_SLOT_TIMES,
  LEGACY_SLOT_TIMES,
  assignCalendarSlots,
  parsePostingSlots,
  reslotCalendar,
} from "./calendar-slots";
import { hasActiveSubscription } from "./subscription";
import { isMissingColumn } from "./reel-batches.functions";
import { loadOutputApproval } from "./reel-approval";
import { isAutopilotScriptedOutput } from "./gallery-autopilot";

const READY_BUCKET = "reel-ready-videos";
const BATCH_WINDOW = 50;
/** Повтор постановки уже стоящих слотов: воркер и так делает его раз в ~20 минут, кабинету хватит раза в 10 минут. */
export const SLOTTED_RETRY_MS = 10 * 60_000;
const lastSlottedRetry = new Map<string, number>();

export type CalendarPlanResult = {
  changed: boolean;
  placed: number;
  moved: number;
  scheduled: number;
};

type Row = {
  id: string;
  batch_id: string;
  sequence: number;
  object_path: string;
  publish_status: string;
  scheduled_for: string | null;
  caption?: string | null;
};

export async function planUserCalendar(p: {
  db: SupabaseClient;
  userId: string;
  now?: Date;
  /** После ручного «В план» и «Подтвердить»: повтор постановки стоящих слотов без паузы SLOTTED_RETRY_MS. */
  forceSlotted?: boolean;
}): Promise<CalendarPlanResult> {
  const { db, userId } = p;
  const now = p.now ?? new Date();
  const none: CalendarPlanResult = { changed: false, placed: 0, moved: 0, scheduled: 0 };
  const [profileRes, batchesRes] = await Promise.all([
    db
      .from("profiles")
      .select("subscription_status, subscription_expires_at, posting_slots, gallery_autopilot")
      .eq("user_id", userId)
      .maybeSingle(),
    db
      .from("reel_batches")
      .select("id, status, kind, reel_style, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(BATCH_WINDOW),
  ]);
  let profile = profileRes.data as {
    subscription_status: string;
    subscription_expires_at: string | null;
    posting_slots?: unknown;
    gallery_autopilot?: boolean | null;
  } | null;
  let slotsColumn = true;
  let autopilotColumn = true;
  if (profileRes.error) {
    if (!isMissingColumn(profileRes.error)) {
      console.error("calendar plan profile failed", profileRes.error.message);
      return none;
    }
    // До миграций 0015/0047: читаем то, что есть, слоты по умолчанию, автопилота нет.
    const core = await db
      .from("profiles")
      .select("subscription_status, subscription_expires_at")
      .eq("user_id", userId)
      .maybeSingle();
    if (core.error) return none;
    profile = core.data as typeof profile;
    const [slots, autopilot] = await Promise.all([
      db.from("profiles").select("posting_slots").eq("user_id", userId).maybeSingle(),
      db.from("profiles").select("gallery_autopilot").eq("user_id", userId).maybeSingle(),
    ]);
    slotsColumn = !slots.error;
    autopilotColumn = !autopilot.error;
    profile = {
      ...(profile as NonNullable<typeof profile>),
      posting_slots: slots.error
        ? null
        : (slots.data as { posting_slots?: unknown } | null)?.posting_slots,
      gallery_autopilot: autopilot.error
        ? null
        : ((autopilot.data as { gallery_autopilot?: boolean | null } | null)?.gallery_autopilot ??
          null),
    };
  }
  if (batchesRes.error) {
    if (!isMissingColumn(batchesRes.error))
      console.error("calendar plan batches failed", batchesRes.error.message);
    return none;
  }
  const active = hasActiveSubscription(profile);
  const customSlots = slotsColumn && Array.isArray(profile?.posting_slots);
  const postingSlots = parsePostingSlots(slotsColumn ? profile?.posting_slots : null);
  const batches = (batchesRes.data ?? []) as { id: string; status: string; kind?: string | null; reel_style?: string | null }[];
  // От старых партий к новым, чтобы новые ролики дописывались в конец (как в кабинете).
  const readyChrono = batches.filter((b) => b.status === "ready").reverse();
  if (!readyChrono.length) return none;
  const readyIds = readyChrono.map((b) => b.id);
  const { data: rows, error: rowsError } = await db
    .from("reel_batch_outputs")
    .select("id, batch_id, sequence, object_path, publish_status, scheduled_for, caption")
    .in("batch_id", readyIds);
  if (rowsError) {
    console.error("calendar plan outputs failed", rowsError.message);
    return none;
  }
  const approval = await loadOutputApproval(
    db,
    (rows ?? []).map((r) => r.id),
  );
  const isApproved = (r: Row) =>
    !approval.persistable || Boolean(approval.approvedAt.get(r.id)) || Boolean(r.scheduled_for);
  const batchOrder = new Map(readyIds.map((id, i) => [id, i]));
  const ordered = [...((rows ?? []) as Row[])].sort(
    (a, b) =>
      (batchOrder.get(a.batch_id) ?? 0) - (batchOrder.get(b.batch_id) ?? 0) ||
      a.sequence - b.sequence,
  );
  const batchById = new Map(batches.map((b) => [b.id, b]));
  const isScripted = (r: Row) => {
    const b = batchById.get(r.batch_id);
    return isAutopilotScriptedOutput({ kind: b?.kind, reelStyle: b?.reel_style, caption: r.caption });
  };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { applyReslotChanges } = await import("./posting-slots.server");
  let moved = 0;
  if (!customSlots) {
    const legacy = reslotCalendar(
      ordered.map((r) => ({
        id: r.id,
        scheduledFor: r.scheduled_for,
        publishStatus: r.publish_status,
      })),
      LEGACY_SLOT_TIMES,
      DEFAULT_SLOT_TIMES,
      now,
    );
    const done = await applyReslotChanges(legacy);
    for (const c of legacy) {
      if (!done.has(c.id)) continue;
      const row = ordered.find((r) => r.id === c.id);
      if (row) row.scheduled_for = c.to;
    }
    moved += done.size;
  }
  // Автопилот включён: флаг и условия открытия (как loadAutopilotFlag).
  let autopilotOn: boolean | null = null;
  const autopilotEnabled = async () => {
    if (autopilotOn !== null) return autopilotOn;
    autopilotOn = false;
    if (autopilotColumn && profile?.gallery_autopilot === true) {
      const { loadAutopilotUnlocked } = await import("./gallery-autopilot.server");
      autopilotOn = await loadAutopilotUnlocked(db, userId);
    }
    return autopilotOn;
  };
  let autoPlan = !approval.persistable;
  if (!autoPlan) {
    try {
      autoPlan = await autopilotEnabled();
    } catch (err) {
      console.error(
        "calendar plan autopilot flag failed",
        err instanceof Error ? err.message : "error",
      );
    }
  }
  // Ролик без файла (сборка оборвалась, файл удалён) в календарь не ставим.
  const unslotted = autoPlan ? ordered.filter((r) => !r.scheduled_for && isApproved(r) && isScripted(r)) : [];
  const noFile = new Set<string>();
  if (unslotted.length) {
    const probe = await supabaseAdmin.storage
      .from(READY_BUCKET)
      .createSignedUrls([...new Set(unslotted.map((r) => r.object_path))], 60);
    if (probe.error) console.error("calendar plan file probe failed", probe.error);
    else {
      const gone = new Set((probe.data ?? []).filter((x) => !x.signedUrl).map((x) => x.path));
      for (const r of unslotted) if (gone.has(r.object_path)) noFile.add(r.id);
    }
  }
  const scriptedOutputs = new Set(ordered.filter((r) => isScripted(r)).map((r) => r.id));
  const assigned = assignCalendarSlots(
    ordered
      .filter((r) => !noFile.has(r.id) && (Boolean(r.scheduled_for) || (autoPlan && isApproved(r) && scriptedOutputs.has(r.id))))
      .map((r) => ({ id: r.id, scheduledFor: r.scheduled_for, publishStatus: r.publish_status })),
    now,
    CALENDAR_MAX_REELS,
    postingSlots,
  );
  // В автопилот встают только сценарные ролики с описанием (не простые и не «Нарезка»).
  const fresh = assigned.filter((s) => s.assigned && !s.movedFrom && scriptedOutputs.has(s.id));
  const wroteFresh = new Set<string>();
  if (fresh.length) {
    const results = await Promise.all(
      fresh.map((s) =>
        supabaseAdmin
          .from("reel_batch_outputs")
          .update({ scheduled_for: s.scheduledFor })
          .eq("id", s.id)
          .is("scheduled_for", null)
          .select("id"),
      ),
    );
    results.forEach((res, i) => {
      if (res.error) console.error("calendar assign failed", res.error);
      else if (res.data?.length) wroteFresh.add(fresh[i]!.id);
    });
  }
  // Перенос пропущенных - условный: если ролик тем временем ушёл в публикацию, не трогаем.
  const missed = assigned
    .filter((s) => s.movedFrom)
    .map((s) => ({ id: s.id, from: s.movedFrom!, to: s.scheduledFor }));
  const movedMissed = await applyReslotChanges(missed);
  moved += movedMissed.size;
  let scheduled = 0;
  const toSchedule = [
    ...new Set([...wroteFresh, ...[...movedMissed].filter((id) => scriptedOutputs.has(id))]),
  ];
  if (active) {
    try {
      if (await autopilotEnabled()) {
        const { autoScheduleFreshOutputs, scheduleSlottedAutopilotOutputs } =
          await import("./auto-schedule.server");
        if (toSchedule.length) {
          scheduled += (
            await autoScheduleFreshOutputs({
              admin: supabaseAdmin as unknown as SupabaseClient,
              userId,
              outputIds: toSchedule,
            })
          ).scheduled;
        }
        // Повтор для слотов, которые уже были в календаре, но пост не создался.
        const last = lastSlottedRetry.get(userId) ?? 0;
        if (p.forceSlotted || now.getTime() - last >= SLOTTED_RETRY_MS) {
          lastSlottedRetry.set(userId, now.getTime());
          scheduled += (
            await scheduleSlottedAutopilotOutputs({
              admin: supabaseAdmin as unknown as SupabaseClient,
              userId,
            })
          ).scheduled;
        }
      }
    } catch (err) {
      console.error("auto-schedule failed", err);
    }
  }
  const placed = wroteFresh.size;
  return { changed: placed > 0 || moved > 0 || scheduled > 0, placed, moved, scheduled };
}
