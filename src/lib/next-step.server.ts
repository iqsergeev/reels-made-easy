/** Состояние аккаунта для следующего задания помощника. Только сервер; ошибки - null (без задания). */
import { parseOnboardingState } from "./onboarding-chat";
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
    const [chat, profile, socials, backings, batches] = await Promise.all([
      db.from("onboarding_chats").select("state").eq("user_id", userId).maybeSingle(),
      db
        .from("profiles")
        .select(
          "subscription_status, subscription_expires_at, gallery_autopilot, zernio_account_id, zernio_tiktok_account_id",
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
    ]);
    const state = parseOnboardingState((chat.data as { state?: unknown } | null)?.state ?? null);
    const p = (profile.data ?? {}) as Record<string, unknown>;
    const ids = ((batches.data ?? []) as { id: string; kind?: string | null }[])
      .filter((b) => b.kind !== "cuts")
      .map((b) => b.id);
    let reels = 0;
    let planned = 0;
    let published = 0;
    if (ids.length) {
      const out = await db
        .from("reel_batch_outputs")
        .select("scheduled_for, publish_status")
        .in("batch_id", ids.slice(0, 200));
      const now = Date.now();
      for (const o of (out.data ?? []) as {
        scheduled_for: string | null;
        publish_status: string | null;
      }[]) {
        reels += 1;
        if (o.publish_status === "published") published += 1;
        else if (
          o.publish_status === "scheduled" ||
          (o.scheduled_for && Date.parse(o.scheduled_for) > now)
        )
          planned += 1;
      }
    }
    const { data: unlockedData, error: unlockedError } = await supabaseAdmin.rpc("autopilot_unlocked", { p_user: userId });
    const autopilotUnlocked = !unlockedError && unlockedData === true;
    const legacySocials =
      (p["zernio_account_id"] ? 1 : 0) + (p["zernio_tiktok_account_id"] ? 1 : 0);
    return {
      unpacked: Boolean(state.completedAt || (state.results && state.direction?.confirmed)),
      started: Object.keys(state.answers).length > 0 || state.skipped.length > 0,
      free: !hasActiveSubscription(p as never),
      backings: backings.error ? 1 : (backings.count ?? 0),
      reels,
      socials: Math.max(socials.error ? 0 : (socials.count ?? 0), legacySocials),
      autopilot: p["gallery_autopilot"] === true && autopilotUnlocked,
      autopilotUnlocked,
      planned,
      published,
    };
  } catch (e) {
    console.error("account facts failed", e instanceof Error ? e.name : "error");
    return null;
  }
}
