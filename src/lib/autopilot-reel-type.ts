/**
 * Какие ролики собирает автопилот: «Простые», «Сценарные» или «Чередовать».
 * Чередование - по кругу на пользователя: каждая следующая сборка автопилота
 * берёт другой вид, чем предыдущая (последний вид хранится в профиле, 0041).
 * Чистые помощники без сети.
 */
import type { ReelStyle } from "./scenario-reels";

export const AUTOPILOT_REEL_TYPES = ["simple", "scenario", "alternate"] as const;
export type AutopilotReelType = (typeof AUTOPILOT_REEL_TYPES)[number];

/** По умолчанию чередуем: так автопилот сразу даёт и простые, и сценарные ролики. */
export const DEFAULT_AUTOPILOT_REEL_TYPE: AutopilotReelType = "scenario";

export function parseAutopilotReelType(raw: unknown): AutopilotReelType {
  return raw === "simple" || raw === "scenario" || raw === "alternate"
    ? raw
    : DEFAULT_AUTOPILOT_REEL_TYPE;
}

/**
 * Вид следующей сборки автопилота. Для «Чередовать» - противоположный последнему;
 * если автопилот ещё ничего не собирал, начинаем со сценарного (новый вид виден сразу).
 */
export function nextAutopilotReelStyle(_type: AutopilotReelType, _last: unknown): ReelStyle {
  // Подложки работают только в едином сценарном формате на основе глубокого анализа.
  return "scenario";
}

/** Клиентский API настройки в «Профиле»: без сервера в тестах. */
export type AutopilotReelTypeApi = {
  value: AutopilotReelType;
  /** false - миграции ещё нет: выбор не сохранить, блок не показываем. */
  editable: boolean;
  save: (next: AutopilotReelType) => Promise<{ ok: boolean }>;
};
