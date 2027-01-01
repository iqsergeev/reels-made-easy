/** Вкладки отдельной админ-панели (/admin). Не путать с разделами кабинета. */
export const ADMIN_TABS = ["scenario", "agents", "hooks", "feedback", "tools"] as const;
export type AdminTab = (typeof ADMIN_TABS)[number];

export function parseAdminTab(value: unknown): AdminTab {
  return value === "agents" || value === "hooks" || value === "feedback" || value === "tools"
    ? value
    : "scenario";
}
