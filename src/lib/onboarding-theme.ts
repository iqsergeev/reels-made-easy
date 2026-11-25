/**
 * Тема онбординг-чата - та же общая тема сайта (src/lib/theme.ts): один выбор на чат и кабинет.
 * Имена оставлены для совместимости с чатом и тестами.
 */
import {
  DARK_QUERY,
  THEME_CHOICES,
  THEME_KEY,
  parseThemeChoice,
  resolveTheme,
  useSiteTheme,
  type Theme,
  type ThemeChoice,
} from "./theme";

export type OnbThemeChoice = ThemeChoice;
export type OnbTheme = Theme;
export const ONB_THEME_KEY = THEME_KEY;
export const ONB_THEME_CHOICES = THEME_CHOICES;
export { DARK_QUERY };
export const parseOnbThemeChoice = parseThemeChoice;

export function resolveOnbTheme(choice: OnbThemeChoice, systemDark: boolean): OnbTheme {
  return resolveTheme(choice, systemDark);
}

export const useOnbTheme = useSiteTheme;
