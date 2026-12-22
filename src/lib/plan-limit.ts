/**
 * Упёрся в тариф: серверные тексты отказа («демо закончилось», «доступно с подпиской»).
 * Вместо красной ошибки интерфейс показывает карточку тарифа (PlanLimitCard).
 * Баланса денег в продукте нет: дальше по тарифу всё упирается в подписку.
 */
import {
  DEMO_HOOK_LIMIT_MESSAGE,
  DEMO_LIMIT_MESSAGE,
  DEMO_YAPPING_LIMIT_MESSAGE,
  DEMO_YAPPING_LIMIT_MESSAGE_EN,
  FREE_EXPRESS_LIMIT_MESSAGE,
} from "./demo-limit";
import { AUTOPILOT_LOCKED_EN, AUTOPILOT_LOCKED_RU } from "./autopilot-gate";

/** Событие «открой экран подписки»: его слушает кабинет (карточка живёт глубоко и не знает про навигацию). */
export const OPEN_PLAN_EVENT = "xreels:open-plan";

export type PlanLimitReason = "demo" | "plan" | "hook" | "express" | "yapping";

const DEMO_RE = /демо закончилось|demo is over|demo has ended/i;
const HOOK_RE = /один заголовок или один сценарн|one headline or one scenario reel per clip/i;
const EXPRESS_RE = /(экспресс-распаковка|быстрая память|быстрая база знаний о тебе) - до пяти вопросов|(express unpacking|quick memory|quick knowledge base about you) is up to five questions/i;
const YAPPING_RE = /до 5 сценариев яппинга|5 сценариев яппинга|up to 5 yapping scenarios|5 free yapping scenarios/i;
const PLAN_RE =
  /доступн[а-яё]* (?:с|в) подписк|только с активной подписк|по подписке|оформи(?:ть)? подписк|subscription_required|reach_subscription_required|available with a subscription|requires? a subscription|subscribe to|come with a subscription/i;

/** Какой это отказ по тарифу; null - обычная ошибка. */
export function planLimitReason(message: string | null | undefined): PlanLimitReason | null {
  const m = (message ?? "").trim();
  if (!m) return null;
  if (m === DEMO_HOOK_LIMIT_MESSAGE || HOOK_RE.test(m)) return "hook";
  if (m === FREE_EXPRESS_LIMIT_MESSAGE || EXPRESS_RE.test(m)) return "express";
  if (m === DEMO_YAPPING_LIMIT_MESSAGE || m === DEMO_YAPPING_LIMIT_MESSAGE_EN || YAPPING_RE.test(m)) return "yapping";
  if (m === DEMO_LIMIT_MESSAGE || DEMO_RE.test(m)) return "demo";
  if (m === AUTOPILOT_LOCKED_RU || m === AUTOPILOT_LOCKED_EN) return "plan";
  if (PLAN_RE.test(m)) return "plan";
  return null;
}

export function isPlanLimitError(message: string | null | undefined): boolean {
  return planLimitReason(message) !== null;
}

/** Просим кабинет открыть «Подписку». false - слушателя нет (тесты, предпросмотр). */
export function requestOpenPlan(): boolean {
  if (typeof window === "undefined") return false;
  return window.dispatchEvent(new CustomEvent(OPEN_PLAN_EVENT, { cancelable: true })) === false;
}

/** Дневной лимит автосоздания роликов с подложкой по подписке (cron overlay-autogen). */
export const OVERLAY_AUTOGEN_PER_DAY = {
  free: 0,
  basic: 3,
  full: 10,
} as const;

export type OverlayPlanTier = keyof typeof OVERLAY_AUTOGEN_PER_DAY;

/** Лимит загрузок подложек в демо-доступе; в платных подписках хранения без жёсткого лимита. */
export const OVERLAY_DEMO_UPLOAD_LIMIT = 5;

export function overlayAutogenDailyLimit(tier: OverlayPlanTier): number {
  return OVERLAY_AUTOGEN_PER_DAY[tier];
}
