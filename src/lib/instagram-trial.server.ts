/** Чтение режима Reels из profiles (0034). До миграции колонок нет - основная лента. */
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  DEFAULT_REELS_SETTING,
  parseReelsSetting,
  type InstagramReelsSetting,
} from "./instagram-trial";
import { isMissingColumn } from "./reel-batches.functions";

export async function loadReelsSetting(
  db: SupabaseClient,
  userId: string,
): Promise<{ setting: InstagramReelsSetting; editable: boolean }> {
  const { data, error } = await db
    .from("profiles")
    .select("instagram_reels_mode, instagram_trial_graduation")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    if (!isMissingColumn(error)) console.error("instagram reels mode load failed", error.message);
    return { setting: DEFAULT_REELS_SETTING, editable: !isMissingColumn(error) };
  }
  return { setting: parseReelsSetting(data), editable: true };
}
