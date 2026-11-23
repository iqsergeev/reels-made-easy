/** Чтение вида роликов автопилота из profiles (0041). До миграции колонок нет - простые, как раньше. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { parseAutopilotReelType, type AutopilotReelType } from "./autopilot-reel-type";
import { isMissingColumn } from "./reel-batches.functions";

export type AutopilotReelTypeState = {
  type: AutopilotReelType;
  /** Вид последней сборки автопилота (для чередования). */
  last: string | null;
  editable: boolean;
};

export async function loadAutopilotReelType(
  db: SupabaseClient,
  userId: string,
): Promise<AutopilotReelTypeState> {
  const { data, error } = await db
    .from("profiles")
    .select("autopilot_reel_type, autopilot_reel_type_last")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    if (!isMissingColumn(error)) console.error("autopilot reel type load failed", error.message);
    // Без миграции автопилот собирает только простые ролики, как до этой настройки.
    return { type: "simple", last: null, editable: false };
  }
  const row = data as {
    autopilot_reel_type?: string | null;
    autopilot_reel_type_last?: string | null;
  } | null;
  return {
    type: parseAutopilotReelType(row?.autopilot_reel_type),
    last: row?.autopilot_reel_type_last ?? null,
    editable: true,
  };
}

/** Запоминает вид последней сборки автопилота. Пишет только сервер (service role). */
export async function saveAutopilotReelTypeLast(userId: string, style: string): Promise<void> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await supabaseAdmin
    .from("profiles")
    .update({ autopilot_reel_type_last: style } as never)
    .eq("user_id", userId);
  if (error && !isMissingColumn(error))
    console.error("autopilot reel type last save failed", error.message);
}
