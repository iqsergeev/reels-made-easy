import { createContext, useContext } from "react";
import type { AutopilotMusicApi } from "@/lib/autopilot-music";
import type { InstagramMusicApi } from "@/lib/instagram-music";

/** Музыка автопилота + каталог Instagram. null - миграции нет или ещё не загрузили. */
export type AutopilotMusicUiApi = AutopilotMusicApi & {
  catalog: InstagramMusicApi;
  needFacebook: boolean;
  tiktokConnected: boolean;
};

export const AutopilotMusicApiContext = createContext<AutopilotMusicUiApi | null>(null);

export function useAutopilotMusicApi(): AutopilotMusicUiApi | null {
  return useContext(AutopilotMusicApiContext);
}
