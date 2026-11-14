import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { hasActiveSubscription } from "./subscription";
import { scheduleSlots } from "./cabinet-content";
import { COUNTED_BATCH_STATUSES, needsPayment } from "./demo-limit";

const READY_BUCKET = "reel-ready-videos";
const DEMO_REELS = 3;
const nicheEnum = z.enum(["expert", "beauty", "realty", "auto", "fitness", "food"]);

export const saveNiche = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ niche: nicheEnum }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.rpc("set_profile_niche", { p_niche: data.niche });
    if (error) console.error("save niche failed", error);
    return { ok: !error };
  });

export type CabinetOutput = {
  id: string;
  sequence: number;
  hook: string;
  url: string;
  publishStatus: string;
  scheduledFor: string | null;
};

/** Ниша, тариф и последняя партия с роликами по подписанным ссылкам (1 час). */
export const getCabinetState = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = context.supabase;
    const { data: profile } = await db
      .from("profiles")
      .select("niche, subscription_status, subscription_expires_at")
      .eq("user_id", context.userId)
      .maybeSingle();
    const active = hasActiveSubscription(profile);
    const { data: batch } = await db
      .from("reel_batches")
      .select("id, status, created_at")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    // Сколько партий уже ушло в демо: после первой без подписки показываем оплату.
    let usedBatches = 0;
    if (!active) {
      const { count } = await db
        .from("reel_batches")
        .select("id", { count: "exact", head: true })
        .eq("user_id", context.userId)
        .in("status", [...COUNTED_BATCH_STATUSES]);
      usedBatches = count ?? 0;
    }
    let outputs: CabinetOutput[] = [];
    let totalOutputs = 0;
    if (batch?.status === "ready") {
      // RLS confirms the rows belong to this user before we sign anything.
      const { data: rows } = await db
        .from("reel_batch_outputs")
        .select("id, sequence, hook_text, object_path, publish_status, scheduled_for")
        .eq("batch_id", batch.id)
        .order("sequence");
      totalOutputs = rows?.length ?? 0;
      const visible = (rows ?? []).slice(0, active ? undefined : DEMO_REELS);
      if (visible.length) {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: signed } = await supabaseAdmin.storage
          .from(READY_BUCKET)
          .createSignedUrls(visible.map((r) => r.object_path), 3600);
        outputs = visible.map((r, i) => ({
          id: r.id,
          sequence: r.sequence,
          hook: r.hook_text,
          url: signed?.[i]?.signedUrl ?? "",
          publishStatus: r.publish_status,
          scheduledFor: r.scheduled_for,
        }));
      }
    }
    return {
      niche: profile?.niche ?? null,
      plan: active ? ("active" as const) : ("demo" as const),
      batch: batch ? { id: batch.id, status: batch.status } : null,
      outputs,
      totalOutputs,
      paymentRequired: needsPayment({ active, usedBatches }),
    };
  });

/** Публикация через Zernio: сразу или по слотам выбранного периода. Только по подписке. */
export const publishOutputs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        batchId: z.string().uuid(),
        outputIds: z.array(z.string().uuid()).min(1).max(500),
        mode: z.enum(["now", "schedule"]),
        periodDays: z.union([z.literal(7), z.literal(14), z.literal(30)]),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = context.supabase;
    const { data: profile } = await db
      .from("profiles")
      .select("subscription_status, subscription_expires_at")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (!hasActiveSubscription(profile))
      return { ok: false as const, error: "Публикация доступна по подписке." };
    const key = process.env["ZERNIO_API_KEY"];
    if (!key) return { ok: false as const, error: "Публикация ещё не настроена." };

    const { data: rows, error } = await db
      .from("reel_batch_outputs")
      .select("id, sequence, hook_text, object_path, publish_status")
      .eq("batch_id", data.batchId)
      .in("id", data.outputIds)
      .order("sequence");
    if (error || !rows?.length) return { ok: false as const, error: "Ролики не найдены." };
    const todo = rows.filter((r) => r.publish_status !== "published" && r.publish_status !== "scheduled");
    if (!todo.length) return { ok: true as const, published: 0, failed: 0 };

    const { firstAccount, createVideoPost } = await import("./zernio.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let account;
    try {
      account = await firstAccount(key);
    } catch (e) {
      console.error("zernio accounts failed", e);
      return { ok: false as const, error: "Сервис публикации не ответил. Попробуй позже." };
    }
    if (!account) return { ok: false as const, error: "Нет подключённого аккаунта TikTok или Instagram." };

    const slots = data.mode === "schedule" ? scheduleSlots(todo.length, data.periodDays) : [];
    let published = 0;
    let failed = 0;
    for (const [i, row] of todo.entries()) {
      const when = slots[i];
      // The link must stay valid until the scheduled publish time.
      const ttl = when ? Math.ceil((Date.parse(when) - Date.now()) / 1000) + 86400 : 3600;
      const { data: signed } = await supabaseAdmin.storage.from("reel-ready-videos").createSignedUrl(row.object_path, ttl);
      try {
        if (!signed) throw new Error("sign failed");
        const post = await createVideoPost(key, {
          account,
          videoUrl: signed.signedUrl,
          caption: row.hook_text,
          scheduledFor: when,
          idempotencyKey: `${row.id}-${when ?? "now"}`,
        });
        await supabaseAdmin
          .from("reel_batch_outputs")
          .update({ zernio_post_id: post.id, publish_status: when ? "scheduled" : "published", scheduled_for: when ?? null })
          .eq("id", row.id);
        published += 1;
      } catch (e) {
        console.error("zernio post failed", row.id, e);
        await supabaseAdmin.from("reel_batch_outputs").update({ publish_status: "failed" }).eq("id", row.id);
        failed += 1;
      }
    }
    return { ok: true as const, published, failed };
  });
