/** Состояние аккаунта для следующего задания помощника. Только сервер; ошибки - null (без задания). */
import { WORKSHOP_RECENT_MS, outputStage } from "./workshop-stages";
import { parseCalendarReelKind } from "./calendar-reel-kind";
import { hasActiveSubscription } from "./subscription";
import type { AccountFacts } from "./next-step";

type R = { data: unknown; error: { message?: string } | null; count?: number | null };

export async function loadAccountFacts(userId: string): Promise<AccountFacts | null> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as unknown as {
      from(t: string): {
        select(
          c: string,
          o?: { count?: "exact"; head?: boolean },
        ): {
          eq(
            c: string,
            v: unknown,
          ): PromiseLike<R> & {
            maybeSingle(): PromiseLike<R>;
            eq(c: string, v: unknown): PromiseLike<R>;
          };
          in(c: string, v: unknown[]): PromiseLike<R>;
        };
      };
    };
    const [profile, socials, backings, batches, bots] = await Promise.all([
      db
        .from("profiles")
        .select(
          "niche, subscription_status, subscription_expires_at, gallery_autopilot, zernio_account_id, zernio_tiktok_account_id",
        )
        .eq("user_id", userId)
        .maybeSingle(),
      db
        .from("social_accounts")
        .select("platform", { count: "exact", head: true })
        .eq("user_id", userId),
      db
        .from("user_backings")
        .select("object_path", { count: "exact", head: true })
        .eq("user_id", userId),
      db.from("reel_batches").select("id, kind").eq("user_id", userId).eq("status", "ready"),
      db
        .from("keyword_bots")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId),
    ]);
    const p = (profile.data ?? {}) as Record<string, unknown>;
    const ids = ((batches.data ?? []) as { id: string; kind?: string | null }[])
      .filter((b) => b.kind !== "cuts")
      .map((b) => b.id);
    let reels = 0;
    let planned = 0;
    let published = 0;
    let awaiting = 0;
    let toApprove = 0;
    if (ids.length) {
      const kindById = new Map(
        ((batches.data ?? []) as { id: string; kind?: string | null }[]).map((b) => [b.id, b.kind ?? "regular"]),
      );
      // approved_at (0061): ролик ждёт «Подтвердить» в «Цехе». До миграции - прежний признак.
      let out = await db
        .from("reel_batch_outputs")
        .select("batch_id, scheduled_for, publish_status, created_at, approved_at")
        .in("batch_id", ids.slice(0, 200));
      const approvalColumn = !out.error;
      if (out.error) {
        out = await db
          .from("reel_batch_outputs")
          .select("batch_id, scheduled_for, publish_status, created_at")
          .in("batch_id", ids.slice(0, 200));
      }
      const now = Date.now();
      for (const o of (out.data ?? []) as {
        batch_id: string;
        scheduled_for: string | null;
        publish_status: string | null;
        created_at: string | null;
        approved_at?: string | null;
      }[]) {
        reels += 1;
        // Тот же этап, что на карточке «Цеха» (workshop-stages): обычный ролик, ещё не подтверждён.
        const born = Date.parse(o.created_at ?? "");
        const regular = parseCalendarReelKind(kindById.get(o.batch_id)) === "regular";
        if (
          regular &&
          (approvalColumn
            ? !o.approved_at && !o.scheduled_for
            : Number.isFinite(born) &&
              now - born < WORKSHOP_RECENT_MS &&
              outputStage({ publishStatus: o.publish_status ?? "none" }) === "ready")
        )
          toApprove += 1;
        if (o.publish_status === "published") published += 1;
        else if (
          o.publish_status === "scheduled" ||
          (o.scheduled_for && Date.parse(o.scheduled_for) > now)
        )
          planned += 1;
        else awaiting += 1;
      }
    }
    const { data: unlockedData, error: unlockedError } = await supabaseAdmin.rpc("autopilot_unlocked", { p_user: userId });
    const autopilotUnlocked = !unlockedError && unlockedData === true;
    const legacySocials =
      (p["zernio_account_id"] ? 1 : 0) + (p["zernio_tiktok_account_id"] ? 1 : 0);
    return {
      direction: typeof p["niche"] === "string" && p["niche"].length > 0,
      free: !hasActiveSubscription(p as never),
      backings: backings.error ? 1 : (backings.count ?? 0),
      reels,
      socials: Math.max(socials.error ? 0 : (socials.count ?? 0), legacySocials),
      autopilot: p["gallery_autopilot"] === true && autopilotUnlocked,
      autopilotUnlocked,
      planned,
      published,
      awaiting,
      toApprove,
      keywordBots: bots.error ? 0 : (bots.count ?? 0),
    };
  } catch (e) {
    console.error("account facts failed", e instanceof Error ? e.name : "error");
    return null;
  }
}
