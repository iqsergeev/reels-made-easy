/**
 * Автопилот выключен у всех по умолчанию и открывается только после трёх шагов:
 * 1) экспресс-распаковка пройдена, 2) первые ролики сделаны, 3) достигнут этап оплаты
 * (активная подписка или демо израсходовано - кабинет уже показывает оплату вместо загрузки).
 *
 * Источник правды - SQL-функция autopilot_unlocked (drizzle/migrations/0052_autopilot_gate.sql):
 * на ней стоят RPC включения, триггер на profiles и фоновая дозаправка.
 * unlockedFromFacts ниже повторяет те же правила для интерфейса и тестов - держать одинаковыми.
 */
import { expressDone } from "./unpack";
import { DEMO_VIDEOS } from "./demo-limit";

/** Код ошибки из базы и из серверных функций, когда автопилот ещё закрыт. */
export const AUTOPILOT_LOCKED = "autopilot_locked";

export const AUTOPILOT_LOCKED_RU = "Автопилот публикации откроется после первых роликов и оплаты подписки";
export const AUTOPILOT_LOCKED_EN = "Publishing autopilot opens after your first reels and subscription payment";

export function autopilotLockedMessage(lang: "ru" | "en" = "ru"): string {
  return lang === "en" ? AUTOPILOT_LOCKED_EN : AUTOPILOT_LOCKED_RU;
}

export function isAutopilotLockedError(error: { message?: string | null } | null | undefined): boolean {
  return /autopilot_locked/i.test(error?.message ?? "");
}

export type AutopilotFacts = {
  /** Завершён онбординг-чат или в нём есть подтверждённое направление и хуки. */
  chatDone?: boolean;
  chatState?: unknown;
  /** Прошла полная распаковка. */
  fullUnpack?: boolean;
  /** Сколько у человека сборок роликов (любых статусов, кроме «Нарезки»). */
  batches: number;
  /** Сколько готовых сборок (status = ready, кроме «Нарезки»). */
  readyBatches: number;
  /** Подложек в демо: сумма source_count по queued, processing, ready. */
  demoUsed: number;
  /** Активная подписка. */
  paid: boolean;
};

export type AutopilotConditions = {
  express: boolean;
  firstReels: boolean;
  paymentStage: boolean;
};

/** Три условия по отдельности (для подсказок и тестов). */
export function autopilotConditions(f: AutopilotFacts): AutopilotConditions {
  const input: Parameters<typeof expressDone>[0] = {
    batches: f.batches,
    fullDone: Boolean(f.fullUnpack),
    chatCompletedAt: f.chatDone ? "done" : null,
  };
  if (f.chatState !== undefined) input.chatState = f.chatState;
  return {
    express: expressDone(input),
    firstReels: f.readyBatches > 0,
    paymentStage: f.paid || f.demoUsed >= DEMO_VIDEOS,
  };
}

/** Все три условия выполнены - автопилот можно включить. */
export function unlockedFromFacts(f: AutopilotFacts): boolean {
  const c = autopilotConditions(f);
  return c.express && c.firstReels && c.paymentStage;
}
