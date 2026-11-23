import { createContext, useContext } from "react";
import type { AutopilotReelTypeApi } from "@/lib/autopilot-reel-type";

/** Вид роликов автопилота (0041). null - миграции нет или ещё не загрузили: блока нет. */
export const AutopilotReelTypeApiContext = createContext<AutopilotReelTypeApi | null>(null);

export function useAutopilotReelTypeApi(): AutopilotReelTypeApi | null {
  return useContext(AutopilotReelTypeApiContext);
}
