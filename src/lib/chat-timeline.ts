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

/**
 * Сообщение об оплате не повторяется подряд. Оплата - это «upsell» (бесплатные закончились)
 * и заказ ролика, упёршийся в оплату. Из двух соседних остаётся последнее: «upsell» убираем
 * из ленты, у заказа прячем только текст об оплате (его вопрос человека остаётся) - id в quiet.
 */
export function dedupePaywall(
  items: readonly ChatTimelineItem[],
  isPaymentJob: (id: string) => boolean,
): { items: ChatTimelineItem[]; quiet: Set<string> } {
  const pay = (i: ChatTimelineItem) => i.kind === "upsell" || (i.kind === "job" && isPaymentJob(i.id));
  const quiet = new Set<string>();
  const out: ChatTimelineItem[] = [];
  items.forEach((item, idx) => {
    const next = items[idx + 1];
    if (pay(item) && next && pay(next)) {
      if (item.kind === "upsell") return;
      quiet.add(item.id);
    }
    out.push(item);
  });
  return { items: out, quiet };
}

/**
 * Разговор с помощником во время распаковки встаёт перед ответом на шаг, если был раньше него:
 * «Хай» (ход помощника), потом «ничем» (ответ на шаг) - в ленте ровно в таком порядке (1.166).
 * answers - ответы на шаги со временем отправки. Ход уходит к первому ответу, который позже его;
 * ходы позже всех ответов (и все ходы у старых данных без времени ответов) остаются в общей ленте.
 */
export function placeTurnsBeforeAnswers<T extends { id: string; at: number }>(
  turns: readonly T[],
  answers: readonly { key: string; at: number }[],
): { before: Map<string, T[]>; rest: T[] } {
  const sorted = answers.filter((a) => Number.isFinite(a.at)).sort((a, b) => a.at - b.at);
  const before = new Map<string, T[]>();
  const rest: T[] = [];
  const ordered = [...turns].sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
  for (const turn of ordered) {
    const owner = sorted.find((a) => a.at > turn.at);
    if (!owner) {
      rest.push(turn);
      continue;
    }
    const list = before.get(owner.key) ?? [];
    list.push(turn);
    before.set(owner.key, list);
  }
  return { before, rest };
}
