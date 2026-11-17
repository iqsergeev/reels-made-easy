/**
 * Тема интерфейса. По умолчанию светлая - на всём сайте (кабинет, воронка, вход, лендинг).
 * Тёмная - только если человек сам её выбрал (переключатель сохраняет выбор в localStorage).
 * Системную тёмную тему не подхватываем.
 */
export type Theme = "light" | "dark";

export const THEME_KEY = "reels-theme";
export const DEFAULT_THEME: Theme = "light";

/** Сохранённый выбор → тема: тёмная только при явном "dark". */
export function resolveTheme(saved: string | null | undefined): Theme {
  return saved === "dark" ? "dark" : DEFAULT_THEME;
}

/**
 * Скрипт в <head> до первой отрисовки: сервер отдаёт data-theme="light",
 * а у выбравших тёмную тему он сразу переключает её - без вспышки светлой/тёмной темы.
 */
export const THEME_INIT_SCRIPT = `try{if(localStorage.getItem(${JSON.stringify(THEME_KEY)})==="dark")document.documentElement.dataset.theme="dark"}catch(e){}`;
