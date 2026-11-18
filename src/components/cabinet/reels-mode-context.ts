import { createContext, useContext } from "react";
import type { InstagramReelsSetting } from "@/lib/instagram-trial";

/**
 * Режим Reels по умолчанию из «Профиля» для окна «Опубликовать» на любой карточке ролика.
 * null - не загружен или миграции нет: блока выбора в окне нет, сервер берёт режим из профиля сам.
 */
export const ReelsModeDefaultContext = createContext<InstagramReelsSetting | null>(null);

export function useReelsModeDefault(): InstagramReelsSetting | null {
  return useContext(ReelsModeDefaultContext);
}
