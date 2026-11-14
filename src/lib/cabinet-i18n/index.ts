/** Словари кабинета (RU/EN). Язык — общий с лендингом: useLang из src/lib/i18n. */
import { useLang, type Lang } from "../i18n";
import { en } from "./en";
import { ru, type CabinetDict } from "./ru";

export type { CabinetDict };
export const CABINET_DICTS: Record<Lang, CabinetDict> = { ru, en };

export function cabinetDict(lang: Lang = "ru"): CabinetDict {
  return CABINET_DICTS[lang];
}

/** Тексты кабинета на выбранном языке. */
export function useT(): CabinetDict {
  return CABINET_DICTS[useLang().lang];
}
