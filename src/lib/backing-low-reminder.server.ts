/**
 * Напоминание в чате OKI и в Telegram, когда подложки в очереди автопилота
 * заканчиваются (<= AUTOPILOT_MIN_BACKINGS) или уже закончились (0).
 * Отправляется не чаще раза в московские сутки (дедупликация по ключу даты).
 */
import { moscowDateKey } from "./calendar-slots";
import { AUTOPILOT_MIN_BACKINGS } from "./autopilot-supply";

export type LowBackingsReminderArgs = {
  backingsCount: number;
  tomorrowReady: number;
  tomorrowNeeded: number;
};

export function shouldSendLowBackingsReminder(backingsCount: number): boolean {
  return Number.isFinite(backingsCount) && backingsCount <= AUTOPILOT_MIN_BACKINGS;
}

export function lowBackingsTurnId(now = new Date()): string {
  return `low-backings-${moscowDateKey(now)}`;
}

/** Текст напоминания в чате OKI (на «ты», короткое тире, без отправки на другие страницы кабинета). */
export function buildOkiLowBackingsText(args: LowBackingsReminderArgs): string {
  const count = Math.max(0, Math.floor(args.backingsCount));
  if (count === 0) {
    return "Подложки в очереди закончились (0 шт.), поэтому новые сценарные ролики на завтра не собираются. Прикрепи новые короткие видео прямо здесь через «+» или догрузи пачку до 100 подложек, и ежедневные публикации продолжатся сами.";
  }
  return `Подложки в очереди заканчиваются - осталось ${count} шт. (на завтра готово ${args.tomorrowReady} из ${args.tomorrowNeeded}). Прикрепи новые короткие видео прямо здесь через «+» или догрузи свежую пачку, чтобы ежедневные публикации не прервались.`;
}

export type LowBackingsNotifyDeps = {
  sendTelegram: (userId: string, args: LowBackingsReminderArgs, now: Date) => Promise<boolean>;
  saveOkiTurn: (userId: string, turn: { id: string; at: number; user: string; answer: { kind: "text"; text: string } }) => Promise<boolean>;
};

const defaultDeps: LowBackingsNotifyDeps = {
  sendTelegram: async (userId, args, now) => {
    const { notifyAutopilotLowSupply } = await import("./telegram/notify.server");
    return notifyAutopilotLowSupply(userId, args, now);
  },
  saveOkiTurn: async (userId, turn) => {
    const { saveHelpTurnFor } = await import("./onboarding-chat.functions");
    return saveHelpTurnFor(userId, turn);
  },
};

/** Отправляет напоминание одновременно в Telegram и в активный чат OKI. Ошибки одного канала не блокируют второй. */
export async function notifyLowBackingsEverywhere(
  userId: string,
  args: LowBackingsReminderArgs,
  now = new Date(),
  deps: LowBackingsNotifyDeps = defaultDeps,
): Promise<{ telegram: boolean; okiChat: boolean }> {
  if (!shouldSendLowBackingsReminder(args.backingsCount)) {
    return { telegram: false, okiChat: false };
  }
  const text = buildOkiLowBackingsText(args);
  const turn = {
    id: lowBackingsTurnId(now),
    at: now.getTime(),
    user: "Напоминание про очередь подложек",
    answer: { kind: "text" as const, text },
  };
  const [telegram, okiChat] = await Promise.all([
    deps.sendTelegram(userId, args, now).catch(() => false),
    deps.saveOkiTurn(userId, turn).catch(() => false),
  ]);
  return { telegram, okiChat };
}
