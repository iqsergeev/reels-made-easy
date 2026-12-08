import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { ProactiveFacts } from "./chat-proactive";

export type ChatProactiveState = {
  userId: string;
  facts: ProactiveFacts;
  /** Когда подтверждён профиль распаковки (для напоминания про подложки). */
  unpackConfirmedAt?: string | null;
} | null;

/** Состояние аккаунта для проактивных подсказок «Чата». Ошибка - null (подсказок нет, чат работает как обычно). */
export const getChatProactiveState = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ChatProactiveState> => {
    const { loadAccountFacts } = await import("./next-step.server");
    const f = await loadAccountFacts(context.userId);
    if (!f) return null;
    return {
      userId: context.userId,
      facts: {
        direction: f.direction,
        backings: f.backings,
        reels: f.reels,
        // «Готов к подтверждению» в «Цехе» - тот же расчёт этапа, что на карточках (workshop-stages).
        awaiting: f.toApprove ?? 0,
        socials: f.socials,
        keywordBots: f.keywordBots ?? 0,
      },
      unpackConfirmedAt: await loadUnpackConfirmedAt(context.userId),
    };
  });

async function loadUnpackConfirmedAt(userId: string): Promise<string | null> {
  try {
    const { loadAuthorRow } = await import("./author-unpack.server");
    const res = await loadAuthorRow(userId);
    return res?.row?.status === "confirmed" ? (res.row.confirmed_at ?? null) : null;
  } catch {
    return null;
  }
}
