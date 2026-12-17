export const DAILY_TEXT_LIBRARY_ENABLED =
  import.meta.env["VITE_XREELS_DAILY_SCRIPTS_UI"] === "true";

/** Working UI label, not a confirmed product name. */
export const dailyTextLibraryCopy = {
  ru: {
    title: "Тексты на каждый день",
    body: "Готовые темы и тексты, которые открываются сразу в телесуфлёре.",
  },
  en: {
    title: "Daily scripts",
    body: "Browse ready-to-read scripts and open any one in the teleprompter.",
  },
} as const;
