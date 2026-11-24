/** Подпись направления в интерфейсе: «Недвижимость · Риелтор». */
import { cleanSubtype, knownSubtype, normalizeNicheId } from "./cabinet-content";
import type { CabinetDict } from "./cabinet-i18n";

export function subtypeLabel(
  t: CabinetDict,
  niche: string | null | undefined,
  subtype: string | null | undefined,
): string {
  const id = normalizeNicheId(niche);
  if (!id) return "";
  const sub = cleanSubtype(id, subtype);
  if (!sub) return "";
  return knownSubtype(id, sub) ? (t.nicheSubtypes[sub] ?? sub) : sub;
}

/** null - направление не выбрано. Старые ниши показываем как «Личный блог / эксперт». */
export function nicheDisplayLabel(
  t: CabinetDict,
  niche: string | null | undefined,
  subtype?: string | null,
): string | null {
  const id = normalizeNicheId(niche);
  if (!id) return null;
  const sub = subtypeLabel(t, id, subtype);
  return sub ? `${t.niches[id].label} · ${sub}` : t.niches[id].label;
}
