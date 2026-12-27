import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  buildGenerationHistory,
  summarizeMonth,
  type GenerationInput,
  type HistoryItem,
  type LedgerInput,
  type MonthSummary,
} from "./generation-history";

export type GenerationHistoryResult =
  { ok: true; items: HistoryItem[]; month: MonthSummary } | { ok: false };

const PAGE = 1000;
const MAX_ROWS = 10000;

async function readAll<T>(
  query: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    const { data, error } = await query(from, from + PAGE - 1);
    if (error) throw new Error("read failed");
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < PAGE) break;
  }
  return out;
}

/** «История генераций» текущего пользователя. Только свои строки, для всех одинаково, включая админов. */
export const getMyGenerationHistory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<GenerationHistoryResult> => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const userId = context.userId;
      const [ledger, generations] = await Promise.all([
        readAll<LedgerInput>((from, to) =>
          supabaseAdmin
            .from("credit_ledger" as never)
            .select("id, delta, reason, created_at")
            .eq("user_id", userId)
            .order("created_at", { ascending: false })
            .range(from, to),
        ),
        readAll<GenerationInput>((from, to) =>
          supabaseAdmin
            .from("generated_content" as never)
            .select("id, kind, model, status, created_at, params, error")
            .eq("user_id", userId)
            .order("created_at", { ascending: false })
            .range(from, to),
        ),
      ]);
      const items = buildGenerationHistory(ledger, generations);
      return { ok: true, items, month: summarizeMonth(items) };
    } catch (e) {
      console.error("getMyGenerationHistory", e instanceof Error ? e.message : e);
      return { ok: false };
    }
  });
