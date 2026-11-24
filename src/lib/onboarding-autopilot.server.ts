/**
 * Что автопилот берёт из онбординг-чата: сохранённые заголовки (по порядку, каждый
 * один раз - счётчик headlines_used) и «честный» режим сценарных роликов
 * (без выдуманных историй клиентов и цифр) для тех, кто прошёл чат.
 * Нет таблицы или строки - автопилот работает как раньше.
 */
import { parseOnboardingState } from "./onboarding-chat";

export type OnboardingHeadline = { text: string; caption: string };
export type OnboardingAutopilot = {
  completed: boolean;
  headlines: OnboardingHeadline[];
  used: number;
};

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export async function loadOnboardingAutopilot(userId: string): Promise<OnboardingAutopilot | null> {
  try {
    const db = await admin();
    const { data, error } = await db
      .from("onboarding_chats" as never)
      .select("state, completed_at, headlines_used")
      .eq("user_id", userId)
      .maybeSingle();
    if (error || !data) return null;
    const row = data as {
      state: unknown;
      completed_at: string | null;
      headlines_used: number | null;
    };
    if (!row.completed_at) return null;
    const state = parseOnboardingState(row.state);
    return {
      completed: true,
      headlines: state.results?.headlines ?? [],
      used: Math.max(0, row.headlines_used ?? 0),
    };
  } catch (e) {
    console.error("onboarding autopilot load failed", e instanceof Error ? e.message : e);
    return null;
  }
}

/** Ещё не использованные заголовки из чата, не больше count. */
export function freshOnboardingHeadlines(
  onb: OnboardingAutopilot | null,
  count: number,
): OnboardingHeadline[] {
  if (!onb || count <= 0) return [];
  return onb.headlines.slice(onb.used, onb.used + count);
}

export async function markOnboardingHeadlinesUsed(userId: string, used: number): Promise<void> {
  try {
    const db = await admin();
    await db
      .from("onboarding_chats" as never)
      .update({ headlines_used: used } as never)
      .eq("user_id", userId);
  } catch (e) {
    console.error("onboarding headlines mark failed", e instanceof Error ? e.message : e);
  }
}
