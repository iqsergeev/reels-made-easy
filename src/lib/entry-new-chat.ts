import { parseCabinetSection } from "@/lib/cabinet-section";

/**
 * Открытие сайта (1.664): вошедший пользователь на базовом /cabinet (без раздела или ?section=chat)
 * сразу видит свежий экран «Новый чат», а не прошлый сохранённый диалог.
 * Прямые ссылки на разделы (?section=...), день медиаплана (?day=), возвраты из подключения соцсети (?ig=...)
 * и настройки (?settings=) не трогаем. Явный диалог (?thread= / ?chat= / ?conversation=) тоже не сбрасываем.
 */
const KEEP_ENTRY_PARAMS = ["day", "ig", "settings", "thread", "chat", "conversation", "tab"];

export function isEntryNewChatUrl(pathname: string, search: string): boolean {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (path !== "/cabinet") return false;
  const raw = search.startsWith("?") ? search.slice(1) : search;
  const params = new URLSearchParams(raw);
  if (KEEP_ENTRY_PARAMS.some((k) => params.has(k))) return false;
  const sectionParam = params.get("section");
  if (sectionParam === null || sectionParam === "") return true;
  return parseCabinetSection(search) === "chat";
}

/** Решение принимается один раз за загрузку документа по первому адресу кабинета. */
let entryDecision: boolean | null = null;

/**
 * Нужно ли открыть свежий «Новый чат» при этой загрузке страницы.
 * Повторный вызов (повторный монтаж в StrictMode, переходы внутри кабинета) возвращает то же решение.
 */
export function shouldOpenEntryNewChat(pathname: string, search: string): boolean {
  if (entryDecision === null) entryDecision = isEntryNewChatUrl(pathname, search);
  return entryDecision;
}

/** Только для тестов. */
export function resetEntryNewChatForTests(): void {
  entryDecision = null;
}
