import { createContext, useContext } from "react";
import type { InstagramReelsModeApi, InstagramReelsSetting } from "@/lib/instagram-trial";

/**
 * Режим Reels по умолчанию из «Профиля» для окна «Опубликовать» на любой карточке ролика.
 * null - не загружен или миграции нет: блока выбора в окне нет, сервер берёт режим из профиля сам.
 */
export const ReelsModeDefaultContext = createContext<InstagramReelsSetting | null>(null);

export function useReelsModeDefault(): InstagramReelsSetting | null {
  return useContext(ReelsModeDefaultContext);
}

/**
 * Режим Reels с сохранением: переключатель рядом с «Автопилотом» и блок в «Профиле» работают
 * с одним состоянием кабинета, поэтому всегда совпадают. null - миграции нет или не загружен.
 */
export const ReelsModeApiContext = createContext<InstagramReelsModeApi | null>(null);

export function useReelsModeApi(): InstagramReelsModeApi | null {
  return useContext(ReelsModeApiContext);
}
