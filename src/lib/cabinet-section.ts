/** Открытый раздел кабинета в адресе: ?section=subscription, ?section=referral. */

export const CABINET_SECTION_PARAM = "section";
export const CABINET_SECTION_VALUES = ["subscription", "referral"] as const;
export type CabinetSection = (typeof CABINET_SECTION_VALUES)[number];

export function isCabinetSection(value: unknown): value is CabinetSection {
  return typeof value === "string" && (CABINET_SECTION_VALUES as readonly string[]).includes(value);
}

/** Читает ?section=subscription или ?section=referral. Неизвестное или пустое значение - раздел из адреса не открыт. */
export function parseCabinetSection(search: string): CabinetSection | null {
  const raw = search.startsWith("?") ? search.slice(1) : search;
  const value = new URLSearchParams(raw).get(CABINET_SECTION_PARAM);
  return isCabinetSection(value) ? value : null;
}

/** Собирает новый search: без раздела параметр убираем, остальные (?payment=, ?day= и т.д.) сохраняем. */
export function cabinetSectionSearch(search: string, section: CabinetSection | null): string {
  const raw = search.startsWith("?") ? search.slice(1) : search;
  const q = new URLSearchParams(raw);
  if (section) q.set(CABINET_SECTION_PARAM, section);
  else q.delete(CABINET_SECTION_PARAM);
  const rest = q.toString();
  return rest ? `?${rest}` : "";
}
