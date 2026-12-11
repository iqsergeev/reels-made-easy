/**
 * Подтверждение роликов в «Цехе» (0061): reel_batch_outputs.approved_at и profiles.auto_approve.
 * «Подтвердить» - ролик готов и уходит в «Мой контент». Публикация - отдельный шаг в «Медиаплане».
 */
import type { SupabaseClient } from "@supabase/supabase-js";

/** Сколько подтверждённых роликов без слота («Ещё не в плане») отдаём «Моём контенте». */
export const UNPLANNED_MAX = 60;
/** Сколько неподтверждённых роликов отдаём «Цеху». */
export const PENDING_MAX = 48;

type ColumnError = { code?: string | null; message?: string | null };

function missingColumn(error: ColumnError): boolean {
  return (
    error.code === "PGRST204" ||
    error.code === "42703" ||
    /column .* does not exist|Could not find the .* column/i.test(error.message ?? "")
  );
}

export type OutputApproval = {
  /** false - колонки approved_at ещё нет: все ролики считаем подтверждёнными, как до 0061. */
  persistable: boolean;
  approvedAt: Map<string, string | null>;
};

/** approved_at по id роликов. Запрос отдельный: до миграции основной список роликов не ломается. */
export async function loadOutputApproval(
  db: Pick<SupabaseClient, "from">,
  ids: readonly string[],
): Promise<OutputApproval> {
  const approvedAt = new Map<string, string | null>();
  if (!ids.length) {
    const probe = await db.from("reel_batch_outputs").select("approved_at").limit(1);
    return { persistable: !probe.error, approvedAt };
  }
  for (let i = 0; i < ids.length; i += 300) {
    const chunk = ids.slice(i, i + 300);
    const { data, error } = await db
      .from("reel_batch_outputs")
      .select("id, approved_at")
      .in("id", chunk);
    if (error) {
      if (!missingColumn(error)) console.error("reel approval load failed", error.message);
      return { persistable: false, approvedAt: new Map() };
    }
    for (const row of (data ?? []) as { id: string; approved_at: string | null }[]) {
      approvedAt.set(row.id, row.approved_at);
    }
  }
  return { persistable: true, approvedAt };
}

/** Ролик можно отдавать в план и автопилоту: подтверждён или уже стоит на слоте (поставлен до 0061). */
export function isApprovedOutput(row: {
  approved_at?: string | null;
  scheduled_for?: string | null;
}): boolean {
  return Boolean(row.approved_at) || Boolean(row.scheduled_for);
}

/** Оставляет только подтверждённые id (до миграции - все). Для автопилота публикации. */
export async function filterApprovedOutputIds(
  db: Pick<SupabaseClient, "from">,
  ids: readonly string[],
): Promise<string[]> {
  if (!ids.length) return [];
  const ok = new Set<string>();
  for (let i = 0; i < ids.length; i += 300) {
    const { data, error } = await db
      .from("reel_batch_outputs")
      .select("id, approved_at, scheduled_for")
      .in("id", ids.slice(i, i + 300));
    if (error) {
      if (missingColumn(error)) return [...ids];
      console.error("reel approval filter failed", error.message);
      return [];
    }
    for (const r of (data ?? []) as { id: string; approved_at: string | null; scheduled_for: string | null }[]) {
      if (isApprovedOutput(r)) ok.add(r.id);
    }
  }
  return ids.filter((id) => ok.has(id));
}
