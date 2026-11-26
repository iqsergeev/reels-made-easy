/**
 * Единая лента чата: сообщения, карточки роликов и статус идут в одном
 * списке по времени создания. Новое сообщение человека сразу встаёт в конец,
 * без промежуточной позиции над карточкой готового ролика.
 */
export type ChatTimelineKind = "history" | "videos" | "job" | "turn" | "upsell" | "paywall";

export type ChatTimelineItem = {
  id: string;
  kind: ChatTimelineKind;
  at: number;
};

const KIND_TIE: Record<ChatTimelineKind, number> = {
  history: 0,
  videos: 1,
  job: 1,
  turn: 2,
  upsell: 3,
  paywall: 4,
};

/** Стабильный порядок: сначала по времени, при равенстве - история, ролики/заказы, ход, подписка. */
export function orderChatTimeline(items: readonly ChatTimelineItem[]): ChatTimelineItem[] {
  return [...items].sort((a, b) => a.at - b.at || KIND_TIE[a.kind] - KIND_TIE[b.kind] || a.id.localeCompare(b.id));
}

export const CHAT_HISTORY_AT = 0;
export const CHAT_VIDEOS_AT = 1;
export const CHAT_PAYWALL_AT = Number.MAX_SAFE_INTEGER;
