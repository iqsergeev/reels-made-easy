/** Запись переноса слотов в базу. Только сервер: пишет service_role. */
import type { ReslotChange } from "./calendar-slots";
import { LOCKED_PUBLISH_STATUSES } from "./calendar-slots";

/**
 * Записывает перенос слотов. scheduled_for пишет только service_role.
 * Обновление условное: если ролик тем временем ушёл в Zernio или его время
 * уже поменялось, строка не совпадёт и останется как есть.
 */
export async function applyReslotChanges(changes: ReslotChange[]): Promise<Set<string>> {
  const moved = new Set<string>();
  if (!changes.length) return moved;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const results = await Promise.all(
    changes.map((c) =>
      supabaseAdmin
        .from("reel_batch_outputs")
        .update({ scheduled_for: c.to })
        .eq("id", c.id)
        .eq("scheduled_for", c.from)
        .not("publish_status", "in", `(${LOCKED_PUBLISH_STATUSES.join(",")})`)
        .select("id"),
    ),
  );
  results.forEach((res, i) => {
    if (res.error) console.error("calendar reslot failed", res.error);
    else if (res.data?.length) moved.add(changes[i]!.id);
  });
  return moved;
}
