/** Занятые времена медиаплана вместе с целевыми аккаунтами роликов. Только сервер. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { accountsFromPublications, type BusySlot, type SlotAccounts } from "./account-time-conflict";

type PubRow = { output_id: string; platform: string; account_id: string | null };

/**
 * Ролики человека в медиаплане (reel_batch_outputs) с их аккаунтами из reel_output_publications.
 * Ролик без строк публикаций - общий слот (accounts = null).
 */
export async function loadBusySlots(
  admin: SupabaseClient,
  batchIds: readonly string[],
  exceptOutputId?: string,
): Promise<BusySlot[]> {
  if (!batchIds.length) return [];
  let q = admin
    .from("reel_batch_outputs")
    .select("id, scheduled_for")
    .in("batch_id", [...batchIds])
    .not("scheduled_for", "is", null);
  if (exceptOutputId) q = q.neq("id", exceptOutputId);
  const { data } = await q;
  const rows = (data ?? []) as { id: string; scheduled_for: string | null }[];
  if (!rows.length) return [];
  const byOutput = new Map<string, PubRow[]>();
  const { data: pubs } = await admin
    .from("reel_output_publications")
    .select("output_id, platform, account_id")
    .in(
      "output_id",
      rows.map((r) => r.id),
    );
  for (const p of (pubs ?? []) as PubRow[]) {
    const list = byOutput.get(p.output_id) ?? [];
    list.push(p);
    byOutput.set(p.output_id, list);
  }
  return rows.map((r) => ({
    at: r.scheduled_for,
    accounts: accountsFromPublications(
      (byOutput.get(r.id) ?? []).map((p) => ({ platform: p.platform, accountId: p.account_id })),
    ),
  }));
}

/** Аккаунты одного ролика по его строкам публикаций. */
export async function loadOutputAccounts(admin: SupabaseClient, outputId: string): Promise<SlotAccounts> {
  const { data } = await admin
    .from("reel_output_publications")
    .select("platform, account_id")
    .eq("output_id", outputId);
  return accountsFromPublications(
    ((data ?? []) as { platform: string; account_id: string | null }[]).map((p) => ({
      platform: p.platform,
      accountId: p.account_id,
    })),
  );
}
