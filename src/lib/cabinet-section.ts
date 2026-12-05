/** Открытый раздел кабинета в адресе: ?section=subscription | referral | mediaplan | library | stats | unpack | chat | agent (старый адрес, кабинет уводит на /admin?tab=agents) | niche (старый адрес direction тоже открывает «Нишу») | keywords | socials. */

export const CABINET_SECTION_PARAM = "section";
export const CABINET_SECTION_VALUES = ["subscription", "referral", "mediaplan", "library", "stats", "unpack", "chat", "agent", "niche", "keywords", "socials"] as const;
export type CabinetSection = (typeof CABINET_SECTION_VALUES)[number];

/** Старые и другие названия разделов: «Календарь» стал «Медиапланом» (1.83), ?section=agents / ?section=agent - админ-панель /admin?tab=agents, «Направление» - «Ниша». */
const SECTION_ALIASES: Record<string, CabinetSection> = { calendar: "mediaplan", agents: "agent", direction: "niche" };

/**
 * Убранные разделы: «Режимы» (?section=profile, старое ?section=modes) с 1.186 не существуют -
 * режим выхода и музыка выбираются у каждого ролика в «Цехе». Ссылка открывает «Цех».
 */
export const REMOVED_SECTIONS = ["profile", "modes"] as const;

export function isRemovedSection(search: string): boolean {
  const raw = search.startsWith("?") ? search.slice(1) : search;
  const value = new URLSearchParams(raw).get(CABINET_SECTION_PARAM);
  return value !== null && (REMOVED_SECTIONS as readonly string[]).includes(value);
}

export function isCabinetSection(value: unknown): value is CabinetSection {
  return typeof value === "string" && (CABINET_SECTION_VALUES as readonly string[]).includes(value);
}

/** Читает ?section=. Старый ?section=calendar - это медиаплан. Неизвестное или пустое значение - раздел не открыт. */
export function parseCabinetSection(search: string): CabinetSection | null {
  const raw = search.startsWith("?") ? search.slice(1) : search;
  const value = new URLSearchParams(raw).get(CABINET_SECTION_PARAM);
  if (isCabinetSection(value)) return value;
  return value ? (SECTION_ALIASES[value] ?? null) : null;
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

/** Старый раздел «Работа агентов» в кабинете переехал в админ-панель. */
export const ADMIN_AGENTS_PATH = "/admin?tab=agents";

export function isMovedAdminSection(section: CabinetSection | null): boolean {
  return section === "agent";
}
