import type { Screen } from "@/lib/cabinet-content";
import type { LibraryTab } from "./AutopostCalendar";
import { isReelsScreen } from "./CabinetNav";

export type MobilePrimaryScreen = "content" | "oki" | "production";

export function mobilePrimaryDestination(
  screen: Screen,
  libraryTab: LibraryTab,
): MobilePrimaryScreen | null {
  if (screen === "chat") return "oki";
  if (isReelsScreen(screen)) return "production";
  if (screen === "calendar" && libraryTab !== "calendar") return "content";
  return null;
}
