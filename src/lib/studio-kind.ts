import { YOUTUBE_CUTS_ENABLED } from "@/lib/features";

/** Тип ролика во вкладке «Студия»: «Ролики с заголовками» (regular), охватные, экспертные (пока заглушка) и «Нарезка видео» (cuts). */

export const STUDIO_KINDS = ["regular", "reach", "expert", "cuts"] as const;
export type StudioKind = (typeof STUDIO_KINDS)[number];

/**
 * По умолчанию открываем «Ролики с заголовками» (regular): туда ведёт и «Добавить ролики» из «Календаря».
 * Охватные собираются из готовых шаблонов (ReachStudio), экспертные — «Скоро».
 */
export const DEFAULT_STUDIO_KIND: StudioKind = "regular";

export const STUDIO_PARAM = "studio";

export function isStudioKind(value: string | null | undefined): value is StudioKind {
  return value === "reach" || value === "regular" || value === "expert" || value === "cuts";
}

/** Вкладки, которые скрываем у обычных пользователей, пока разделы закрыты. */
export function isTrendOrExpertStudioKind(kind: StudioKind): boolean {
  return kind === "reach" || kind === "expert";
}

/** Какие вкладки показывать в «Цехе»: скрытые разделы не показываем, пока их флаги закрыты. */
export function visibleStudioKinds(
  canSeeTrendAndExpert: boolean,
  youtubeCutsEnabled = YOUTUBE_CUTS_ENABLED,
): readonly StudioKind[] {
  return STUDIO_KINDS.filter((kind) => {
    if (isTrendOrExpertStudioKind(kind) && !canSeeTrendAndExpert) return false;
    if (kind === "cuts" && !youtubeCutsEnabled) return false;
    return true;
  });
}

/** Глубокая ссылка ?studio=reach|expert|cuts при закрытом флаге ведёт на вкладку по умолчанию. */
export function resolveStudioKind(
  requested: StudioKind,
  canSeeTrendAndExpert: boolean,
  youtubeCutsEnabled = YOUTUBE_CUTS_ENABLED,
): StudioKind {
  return visibleStudioKinds(canSeeTrendAndExpert, youtubeCutsEnabled).includes(requested)
    ? requested
    : DEFAULT_STUDIO_KIND;
}

/** Читает ?studio=reach|regular|expert|cuts. Неизвестное значение и пустой адрес — обычные. */
export function parseStudioKind(search: string): StudioKind {
  const raw = search.startsWith("?") ? search.slice(1) : search;
  const value = new URLSearchParams(raw).get(STUDIO_PARAM);
  return isStudioKind(value) ? value : DEFAULT_STUDIO_KIND;
}

/** Собирает новый search: для значения по умолчанию параметр убираем. */
export function studioSearch(search: string, kind: StudioKind): string {
  const raw = search.startsWith("?") ? search.slice(1) : search;
  const q = new URLSearchParams(raw);
  if (kind === DEFAULT_STUDIO_KIND) q.delete(STUDIO_PARAM);
  else q.set(STUDIO_PARAM, kind);
  const rest = q.toString();
  return rest ? `?${rest}` : "";
}
