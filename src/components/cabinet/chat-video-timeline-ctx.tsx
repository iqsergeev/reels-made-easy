import { createContext, isValidElement, type ComponentType, type ReactElement, type ReactNode } from "react";
import type { ChatJob } from "@/lib/chat-jobs";

export type ChatVideoTimelineApi = {
  jobs: ChatJob[];
  /** quietPay: сообщение об оплате уже стоит рядом в ленте - второй раз не повторяем. */
  JobBlock: ComponentType<{ job: ChatJob; quietPay?: boolean }>;
  afterJobs: ReactNode;
  /** Есть подписка: предложение полной распаковки не показываем. */
  paid?: boolean;
  /** Сколько заказов уже дали готовые ролики. */
  readyCount?: number;
  /** Сколько готовых роликов у человека всего (чат и Студия). */
  readyReels?: number;
  /** Открыть оплату подписки в чате. */
  openPaywall?: () => void;
};

export const ChatVideoTimelineCtx = createContext<ChatVideoTimelineApi | null>(null);

export function isTimelineHost(node: ReactNode): node is ReactElement<{ wrap?: ReactNode }> {
  return isValidElement(node) && typeof node.type !== "string" && Boolean((node.type as { wrapsTimeline?: boolean }).wrapsTimeline);
}
