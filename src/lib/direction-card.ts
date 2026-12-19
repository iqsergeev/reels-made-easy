/**
 * Страница и окно «Ниша»: всё, что кабинет знает о человеке и его нише, в одном месте (свободный профиль, без готового списка).
 * Чистые функции и типы - сервер в direction-card.functions.ts, окно - components/cabinet/DirectionDialog.tsx.
 *
 * Где лежит:
 * - имя, фамилия, соцсети - profiles.first_name / last_name / social_links (0056);
 * - старое готовое направление - profiles.niche / niche_subtype (0044): новым людям ставится общая метка, выбрать из списка нельзя;
 * - бриф онбординга - profiles.about / site_url / brief_product / brief_audience / brief_tone / brief_notes (0013);
 * - разбор полной распаковки - profiles.unpack_profile (0050, формат src/lib/unpack.ts).
 * Хуки, сценарии и автопилот читают те же колонки, поэтому после «Сохранить» новые хуки берут новые данные.
 */
import { sanitizeDashes } from "./hook-text";
import { NICHE_SUBTYPE_MAX, cleanSubtype, normalizeNicheId, type NicheId } from "./cabinet-content";
import type { UnpackProfile } from "./unpack";

export const NAME_MAX = 60;
export const SOCIAL_MAX = 8;
export const SOCIAL_ITEM_MAX = 200;
export const PRODUCT_MAX = 200;
export const AUDIENCE_MAX = 200;
export const ABOUT_CARD_MAX = 600;
export const SITE_CARD_MAX = 300;
export const NOTES_MAX = 5;
export const NOTE_ITEM_MAX = 300;

export type DirectionIdentity = {
  firstName: string;
  lastName: string;
  site: string;
  socials: string[];
};

export type DirectionBrief = {
  niche: NicheId | "";
  nicheSubtype: string;
  product: string;
  audience: string;
  about: string;
  tone: "ty" | "vy";
  notes: string[];
};

export type DirectionCard = DirectionIdentity &
  DirectionBrief & {
    /** Разбор полной распаковки; null - распаковку ещё не проходили. */
    unpack: UnpackProfile | null;
    /** Колонки имени и соцсетей есть (миграция 0056 накатана). */
    identityAvailable: boolean;
  };

export const EMPTY_DIRECTION_CARD: DirectionCard = {
  firstName: "",
  lastName: "",
  site: "",
  socials: [],
  niche: "",
  nicheSubtype: "",
  product: "",
  audience: "",
  about: "",
  tone: "ty",
  notes: [],
  unpack: null,
  identityAvailable: false,
};

/** Строка поля: тире - короткое, пробелы схлопнуты, длина ограничена. */
export function cleanLine(raw: unknown, max: number): string {
  if (typeof raw !== "string") return "";
  return sanitizeDashes(raw).replace(/\s+/g, " ").trim().slice(0, max);
}

/** Многострочный текст («О себе»): лишние пустые строки убираем. */
export function cleanText(raw: unknown, max: number): string {
  if (typeof raw !== "string") return "";
  return sanitizeDashes(raw)
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, max);
}

/** Список из textarea: одна строка - один пункт, пустые и повторы убираем. */
export function linesToList(raw: string, max: number, itemMax: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const t = cleanLine(line, itemMax);
    const key = t.toLowerCase();
    if (!t || seen.has(key)) continue;
    seen.add(key);
    out.push(t);
    if (out.length >= max) break;
  }
  return out;
}

/** Соцсети из textarea: ссылки и @ники можно вставить пачкой - через перенос строки, пробел, запятую или точку с запятой. */
export function socialsToList(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[\s,;]+/)) {
    const t = cleanLine(part, SOCIAL_ITEM_MAX);
    const key = t.toLowerCase();
    if (!t || seen.has(key)) continue;
    seen.add(key);
    out.push(t);
    if (out.length >= SOCIAL_MAX) break;
  }
  return out;
}

export function listToLines(list: readonly string[] | null | undefined): string {
  return (list ?? []).join("\n");
}

/** Профиль из базы -> карточка. Любое странное значение - пустое поле, окно не падает. */
export function cardFromProfileRow(
  row: Record<string, unknown> | null | undefined,
  unpack: UnpackProfile | null,
  identityAvailable: boolean,
): DirectionCard {
  const r = row ?? {};
  const niche = normalizeNicheId(r["niche"]);
  const arr = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  return {
    firstName: cleanLine(r["first_name"], NAME_MAX),
    lastName: cleanLine(r["last_name"], NAME_MAX),
    site: cleanLine(r["site_url"], SITE_CARD_MAX),
    socials: arr(r["social_links"]).map((s) => cleanLine(s, SOCIAL_ITEM_MAX)).filter(Boolean).slice(0, SOCIAL_MAX),
    niche: niche ?? "",
    nicheSubtype: niche ? cleanSubtype(niche, typeof r["niche_subtype"] === "string" ? r["niche_subtype"] : "") : "",
    product: cleanLine(r["brief_product"], PRODUCT_MAX),
    audience: cleanLine(r["brief_audience"], AUDIENCE_MAX),
    about: cleanText(r["about"], ABOUT_CARD_MAX),
    tone: r["brief_tone"] === "vy" ? "vy" : "ty",
    notes: arr(r["brief_notes"]).map((s) => cleanLine(s, NOTE_ITEM_MAX)).filter(Boolean).slice(0, NOTES_MAX),
    unpack,
    identityAvailable,
  };
}

/** Подтип для сохранения: свой текст обрезаем до лимита колонки. */
export function subtypeForSave(niche: NicheId | "", subtype: string): string {
  return niche ? cleanSubtype(niche, subtype.slice(0, NICHE_SUBTYPE_MAX)) : "";
}

/**
 * Разбор распаковки проходит проверку parseUnpackProfile только с «Как я тебя понял»,
 * позиционированием и хотя бы одной болью. Пустая строка - всё в порядке.
 */
export function unpackEditError(p: UnpackProfile | null): string {
  if (!p) return "";
  if (!p.summary.trim()) return "Заполни «Как я тебя понял» в базе знаний о тебе";
  if (!p.positioning.trim()) return "Заполни «Позиционирование» в базе знаний о тебе";
  if (!p.pains.some((x) => x.trim())) return "Оставь хотя бы одну боль аудитории в базе знаний о тебе";
  return "";
}
