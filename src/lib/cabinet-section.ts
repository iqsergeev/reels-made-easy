/** Открытый раздел кабинета в адресе: ?section=referral | mediaplan | content («Мой контент», бывшая «Библиотека»: старые ?section=library и ?section=archive ведут сюда) | stats | unpack | studio («Цех») | billing («Оплата и подписка») | chat | agent (старый адрес, кабинет уводит на /admin?tab=agents) | keywords | mcp | modules (старый адрес «Модулей»: открывает блок «Модули» в окне «Мой аккаунт») | zernio (вкладка Zernio: подключённые аккаунты). Старый ?section=socials («Социальные сети») открывает вкладку Zernio. Старые ?section=niche и ?section=direction открывают «Распаковку». Старый ?section=subscription открывает «Оплату и подписку». */

import { SUBSCRIPTION_ANCHOR } from "@/lib/profile-sections";

export const CABINET_SECTION_PARAM = "section";
export const CABINET_SECTION_VALUES = ["referral", "mediaplan", "content", "stats", "unpack", "studio", "billing", "chat", "agent", "keywords", "mcp", "modules", "zernio", "trends", "analysis", "history"] as const;
export type CabinetSection = (typeof CABINET_SECTION_VALUES)[number];

/** Старые и другие названия разделов: «Календарь» стал «Медиапланом» (1.83), ?section=agents / ?section=agent - админ-панель /admin?tab=agents, «Ниша» и «Направление» - «Распаковка», «Подписка» - экран «Оплата и подписка» (billing). */
const SECTION_ALIASES: Record<string, CabinetSection> = { factory: "studio", "content-factory": "studio", content_factory: "studio", kontent_zavod: "studio", library: "content", archive: "content", calendar: "mediaplan", agents: "agent", direction: "unpack", niche: "unpack", memory: "unpack", subscription: "billing", socials: "zernio", production: "studio", workshop: "studio", ceh: "studio", trend: "trends", "account-analysis": "analysis" };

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
  const section = isCabinetSection(value) ? value : value ? (SECTION_ALIASES[value] ?? null) : null;
  // «Распаковки» как раздела больше нет (1.458): старые ?section=unpack | niche | direction | memory открывают «Разбор аккаунта».
  return section === "unpack" ? "analysis" : section;
}

/** Собирает новый search: без раздела параметр убираем, остальные (?payment=, ?day= и т.д.) сохраняем. */
export function cabinetSectionSearch(search: string, section: CabinetSection | null): string {
  const raw = search.startsWith("?") ? search.slice(1) : search;
  const q = new URLSearchParams(raw);
  if (section) q.set(CABINET_SECTION_PARAM, sectionParamValue(section));
  else q.delete(CABINET_SECTION_PARAM);
  const rest = q.toString();
  return rest ? `?${rest}` : "";
}

/**
 * «Цех» стал вкладкой «Производство» внутри «Моего контента» (1.437).
 * Внутри кабинета раздел по-прежнему называется studio (ссылки OKI, подсказки, обратная связь),
 * а в адрес пишем ?section=production. Старые ?section=studio, ?section=workshop и ?section=ceh открывают ту же вкладку.
 */
export const PRODUCTION_SECTION_PARAM = "production";

function sectionParamValue(section: CabinetSection): string {
  return section === "studio" ? PRODUCTION_SECTION_PARAM : section;
}

/** В адресе старое имя «Цеха» (?section=studio | workshop | ceh): кабинет заменяет его на ?section=production. */
export function isLegacyStudioSectionParam(search: string): boolean {
  const raw = search.startsWith("?") ? search.slice(1) : search;
  return ["studio", "workshop", "ceh"].includes(new URLSearchParams(raw).get(CABINET_SECTION_PARAM) ?? "");
}

/** Канонический адрес вкладки «Производство»: ?section=production, остальные параметры сохраняем. */
export function productionSectionUrl(pathname: string, search: string): string {
  return pathname + cabinetSectionSearch(search, "studio");
}

/** Старый раздел «Работа агентов» в кабинете переехал в админ-панель. */
export const ADMIN_AGENTS_PATH = "/admin?tab=agents";

export function isMovedAdminSection(section: CabinetSection | null): boolean {
  return section === "agent";
}

/** Старый адрес «Подписка»: ?section=subscription. */
export function isSubscriptionSectionParam(search: string): boolean {
  const raw = search.startsWith("?") ? search.slice(1) : search;
  return new URLSearchParams(raw).get(CABINET_SECTION_PARAM) === "subscription";
}

/**
 * Нужно открыть «Оплату и подписку»: ?section=billing, старый ?section=subscription
 * или якорь #subscription-plan (старые ссылки вида ?section=socials#subscription-plan).
 */
export function wantsSubscriptionBlock(search: string, hash = ""): boolean {
  const raw = search.startsWith("?") ? search.slice(1) : search;
  const id = hash.startsWith("#") ? hash.slice(1) : hash;
  return (
    new URLSearchParams(raw).get(CABINET_SECTION_PARAM) === "billing" ||
    isSubscriptionSectionParam(search) ||
    id === SUBSCRIPTION_ANCHOR
  );
}


/** Старые адреса раздела «Ниша» / «Направление». */
export function isLegacyNicheSectionParam(search: string): boolean {
  const raw = search.startsWith("?") ? search.slice(1) : search;
  return ["niche", "direction", "unpack", "memory"].includes(new URLSearchParams(raw).get(CABINET_SECTION_PARAM) ?? "");
}

/** Канонический адрес: ?section=unpack, остальные параметры сохраняем. */
export function unpackSectionUrl(pathname: string, search: string): string {
  return `${pathname}${cabinetSectionSearch(search, "analysis")}`;
}

/** Канонический адрес «Оплаты и подписки»: ?section=billing без якоря, остальные параметры сохраняем. */
export function subscriptionBlockUrl(pathname: string, search: string): string {
  const search2 = cabinetSectionSearch(search, "billing");
  return `${pathname}${search2}`;
}

/**
 * «Контент-завод» (экран «Что создаём?», ?section=production и старые studio | workshop | ceh | factory)
 * убран из платформы: создание живёт в чатах OKI. Любая такая ссылка открывает чат OKI (?section=chat).
 */
export function isRemovedFactorySection(search: string): boolean {
  return parseCabinetSection(search) === "studio";
}

/** Адрес чата OKI вместо убранного «Контент-завода», остальные параметры сохраняем. */
export function okiChatSectionUrl(pathname: string, search: string): string {
  return pathname + cabinetSectionSearch(search, "chat");
}
