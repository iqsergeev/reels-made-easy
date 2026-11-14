import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { hasActiveSubscription } from "./subscription";
import { scheduleSlots } from "./cabinet-content";
import { COUNTED_BATCH_STATUSES, needsPayment, remainingDemoVideos, usedVideosFromBatches } from "./demo-limit";
import { parseCodeWordMode } from "./code-words";
import { captionWord, hookForVideo, reelCaption } from "./hook-text";
import type { HookLang } from "./cabinet-content";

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
  /** Текст на видео — без призыва с кодовым словом. */
  hook: string;
  /** Подпись к ролику: хук и призыв написать кодовое слово в комментариях. */
  caption: string;
  /** Ссылка для просмотра в плеере (подписана на 1 час). */
  url: string;
  /** Та же запись, но с Content-Disposition: attachment — для кнопки «Скачать». */
  downloadUrl: string;
  publishStatus: string;
  scheduledFor: string | null;
};

export type CabinetBatch = { id: string; status: string; createdAt: string; sourceCount: number };

/** Сколько партий пользователя в каждом статусе (по последним BATCH_WINDOW партиям). */
export type CabinetQueue = { queued: number; processing: number; ready: number; failed: number };

const BATCH_WINDOW = 50;

/** Срок жизни ссылок на готовые ролики: короткий, кабинет обновляет их при каждой загрузке. */
const SIGNED_URL_TTL = 3600;

/**
 * Ниша, тариф, последняя партия и ролики последней ГОТОВОЙ партии.
 * Готовые ролики берутся отдельно от последней партии: если человек уже загрузил
 * новую партию (она в очереди или упала), прошлые ролики не пропадают из кабинета.
 */
export const getCabinetState = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = context.supabase;
    const { data: profile, error: profileError } = await db
      .from("profiles")
      .select("niche, subscription_status, subscription_expires_at")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (profileError) {
      console.error("cabinet profile failed", profileError);
      throw new Error("Не удалось загрузить профиль.");
    }
    const active = hasActiveSubscription(profile);
    // Кодовое слово и бриф читаем отдельно: до миграций 0008/0013 колонок нет, и кабинет не должен ломаться.
    const { data: brief } = await db.from("profiles").select("code_word").eq("user_id", context.userId).maybeSingle();
    const { data: saved } = await db
      .from("profiles")
      .select("code_word_mode, about, site_url, brief_product, brief_audience, brief_tone, brief_notes")
      .eq("user_id", context.userId)
      .maybeSingle();
    // Instagram через Zernio (0013): до миграции колонки нет — считаем, что не подключён.
    const { data: insta } = await db
      .from("profiles")
      .select("instagram_username, zernio_account_id")
      .eq("user_id", context.userId)
      .maybeSingle();
    const { data: batches, error: batchError } = await db
      .from("reel_batches")
      .select("id, status, created_at, source_count")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(BATCH_WINDOW);
    if (batchError) {
      console.error("cabinet batches failed", batchError);
      throw new Error("Не удалось загрузить партии.");
    }
    const latest = batches?.[0] ?? null;
    const ready = batches?.find((b) => b.status === "ready") ?? null;

    // Сколько подложек уже ушло в демо: после трёх без подписки показываем оплату.
    let usedDemoVideos = 0;
    if (!active) {
      const { data: counted, error: usedError } = await db
        .from("reel_batches")
        .select("source_count, status")
        .eq("user_id", context.userId)
        .in("status", [...COUNTED_BATCH_STATUSES]);
      if (usedError) console.error("cabinet demo usage failed", usedError);
      usedDemoVideos = usedVideosFromBatches(counted);
    }
    const remainingDemo = active ? 0 : remainingDemoVideos(usedDemoVideos);
    let outputs: CabinetOutput[] = [];
    let totalOutputs = 0;
    const tone = saved?.brief_tone === "vy" ? ("vy" as const) : ("ty" as const);
    if (ready) {
      // RLS confirms the rows belong to this user before we sign anything.
      const { data: rows, error: rowsError } = await db
        .from("reel_batch_outputs")
        .select("id, sequence, hook_text, object_path, publish_status, scheduled_for")
        .eq("batch_id", ready.id)
        .order("sequence");
      const { data: readyBatch } = await db.from("reel_batches").select("lang").eq("id", ready.id).maybeSingle();
      const { data: assetWords } = await db
        .from("reel_batch_assets")
        .select("code_word")
        .eq("batch_id", ready.id)
        .order("created_at")
        .order("id");
      const batchLang: HookLang = readyBatch?.lang === "en" ? "en" : "ru";
      if (rowsError) console.error("cabinet outputs failed", rowsError);
      totalOutputs = rows?.length ?? 0;
      const visible = (rows ?? []).slice(0, active ? undefined : DEMO_REELS);
      if (visible.length) {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const bucket = supabaseAdmin.storage.from(READY_BUCKET);
        const paths = visible.map((r) => r.object_path);
        const [view, download] = await Promise.all([
          bucket.createSignedUrls(paths, SIGNED_URL_TTL),
          bucket.createSignedUrls(paths, SIGNED_URL_TTL, { download: true }),
        ]);
        if (view.error || download.error) console.error("cabinet sign failed", view.error ?? download.error);
        const viewUrl = new Map((view.data ?? []).map((s) => [s.path, s.signedUrl]));
        const downloadUrl = new Map((download.data ?? []).map((s) => [s.path, s.signedUrl]));
        outputs = visible.map((r, i) => {
          const word = captionWord(r.hook_text, assetWords?.[i]?.code_word);
          return {
            id: r.id,
            sequence: r.sequence,
            hook: hookForVideo(r.hook_text),
            caption: reelCaption(r.hook_text, word, batchLang, tone),
            url: viewUrl.get(r.object_path) ?? "",
            downloadUrl: downloadUrl.get(r.object_path) ?? viewUrl.get(r.object_path) ?? "",
            publishStatus: r.publish_status,
            scheduledFor: r.scheduled_for,
          };
        });
      }
    }
    const toBatch = (b: { id: string; status: string; created_at: string; source_count: number }): CabinetBatch => ({
      id: b.id,
      status: b.status,
      createdAt: b.created_at,
      sourceCount: b.source_count,
    });
    const queue: CabinetQueue = { queued: 0, processing: 0, ready: 0, failed: 0 };
    for (const b of batches ?? []) {
      if (b.status in queue) queue[b.status as keyof CabinetQueue] += 1;
    }
    // Старые партии сверху вниз: первая в очереди будет взята воркером раньше.
    const activeBatches = (batches ?? [])
      .filter((b) => b.status === "queued" || b.status === "processing")
      .reverse()
      .map(toBatch);
    return {
      niche: profile?.niche ?? null,
      codeWord: brief?.code_word ?? null,
      codeWordMode: parseCodeWordMode(saved?.code_word_mode),
      instagram: insta?.zernio_account_id ? { username: insta.instagram_username ?? "" } : null,
      /** Бриф из онбординга (миграция 0013): уходит в генерацию хуков. */
      brief: {
        about: saved?.about ?? "",
        site: saved?.site_url ?? "",
        product: saved?.brief_product ?? "",
        audience: saved?.brief_audience ?? "",
        tone: saved?.brief_tone === "vy" ? ("vy" as const) : ("ty" as const),
        notes: saved?.brief_notes ?? [],
      },
      plan: active ? ("active" as const) : ("demo" as const),
      /** Самая свежая партия (любой статус). */
      batch: latest ? toBatch(latest) : null,
      /** Последняя готовая партия, чьи ролики лежат в outputs. */
      readyBatch: ready ? toBatch(ready) : null,
      outputs,
      totalOutputs,
      paymentRequired: needsPayment({ active, usedVideos: usedDemoVideos }),
      usedDemoVideos,
      remainingDemoVideos: remainingDemo,
      queue,
      /** Партии в очереди и в монтаже, от старой к новой. */
      activeBatches,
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
    const { data: batchInfo } = await db.from("reel_batches").select("lang").eq("id", data.batchId).maybeSingle();
    const { data: assetWords } = await db
      .from("reel_batch_assets")
      .select("code_word")
      .eq("batch_id", data.batchId)
      .order("created_at")
      .order("id");
    const { data: brief } = await db
      .from("profiles")
      .select("code_word, brief_tone")
      .eq("user_id", context.userId)
      .maybeSingle();
    const publishLang: HookLang = batchInfo?.lang === "en" ? "en" : "ru";
    const publishTone = brief?.brief_tone === "vy" ? ("vy" as const) : ("ty" as const);
    const wordFor = (row: (typeof rows)[number]) =>
      captionWord(row.hook_text, assetWords?.[(row.sequence ?? 1) - 1]?.code_word);
    const todo = rows.filter((r) => r.publish_status !== "published" && r.publish_status !== "scheduled");
    if (!todo.length) return { ok: true as const, published: 0, failed: 0 };

    const { firstAccount, createVideoPost } = await import("./zernio.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Свой Instagram пользователя (подключён через Zernio) — в приоритете; иначе общий аккаунт.
    const { data: own } = await supabaseAdmin
      .from("profiles")
      .select("zernio_account_id")
      .eq("user_id", context.userId)
      .maybeSingle();
    let account: { id: string; platform: string } | null = own?.zernio_account_id
      ? { id: own.zernio_account_id, platform: "instagram" }
      : null;
    try {
      account ??= await firstAccount(key);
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
          caption: reelCaption(row.hook_text, wordFor(row), publishLang, publishTone),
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
