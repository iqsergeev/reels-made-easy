import { productionTextAccountId } from "./production-text-source";
import { prepareWorkshopRequest, readWorkshopRequest, workshopRequestIds } from "./workshop-draft-request.server";
/**
 * «Цех»: серверные функции заготовок (0054). Писать в workshop_drafts может только сервер
 * (админ-клиент после проверки владельца). Сборка идёт через ту же очередь, что и
 * «Собрать ролики» (queueRegularReelBatch): демо-лимит, распаковка и воркер - как раньше.
 */
import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { parseVideoOptions, serializeVideoOptions, type VideoOptions } from "./video-mode";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { NICHE_IDS, cleanSubtype } from "./cabinet-content";
import { ABOUT_MAX } from "./brief-infer";
import { IMAGE_TYPES } from "./upload-queue";
import {
  WORKSHOP_ADD_MAX,
  WORKSHOP_AUTOFILL_BATCH,
  composeDraftExtras,
  WORKSHOP_BUILD_CHUNK,
  WORKSHOP_BUILT_SHOW_MS,
  WORKSHOP_DRAFTS_MAX,
  buildChunks,
  splitReusedBackings,
  type WorkshopBuildReason,
  cleanCaption,
  cleanDraftPatch,
  cleanHookText,
  draftAfterBatch,
  draftFromRow,
  type WorkshopDraft,
  type WorkshopDraftRow,
} from "./workshop-drafts";
import { isStaleBuildingWithoutBatch, isStaleRequest } from "./workshop-resume";
import { reviewedWorkshopScenario } from "./workshop-scenario-review";
import { reviewedWorkshopHeadline } from "./workshop-headline-review";
import { hasNativeWorkshopReview, NATIVE_REVIEW_COLUMN, NATIVE_REVIEW_MARKER, withNativeWorkshopReview } from "./workshop-review-marker";
import { SCENARIO_TEXT_MAX } from "./scenario-samples";
import { HOOK_TEXT_MAX, optionalCodeWord } from "./hook-text";
import { SCENARIO_CAPTION_MAX } from "./scenario-reels";
import { resolveTextStyle, serializeTextStyle, textStyleColumn, textStyleSchema } from "./text-style";

const COLUMNS =
  "id, object_path, file_name, file_size, content_type, hook_text, caption, code_word, code_word_reward, status, batch_id, last_error, built_at, created_at, updated_at, autofill_done, reel_style, text_style";
/** С полем «нажато Собрать» (0082): до миграции его нет, тогда читаем COLUMNS. */
const COLUMNS_RESUME = `${COLUMNS}, build_requested_at`;
/** Без text_style (0083): если миграция вида текста ещё не применена, читаем без него. */
const COLUMNS_NO_TEXT_STYLE = COLUMNS.replace(", text_style", "");
const COLUMNS_RESUME_NO_TEXT_STYLE = `${COLUMNS_NO_TEXT_STYLE}, build_requested_at`;

function missingTextStyleColumn(
  error: { code?: string | null; message?: string | null } | null | undefined,
): boolean {
  return Boolean(error) && /text_style/i.test(error?.message ?? "");
}

function missingResumeColumn(
  error: { code?: string | null; message?: string | null } | null | undefined,
): boolean {
  return Boolean(error) && /build_requested_at|processing_started_at/i.test(error?.message ?? "");
}

const ID = z.string().uuid();

function missingTable(
  error: { code?: string | null; message?: string | null } | null | undefined,
): boolean {
  if (!error) return false;
  return (
    ["PGRST205", "42P01"].includes(error.code ?? "") ||
    /workshop_drafts|could not find the table/i.test(error.message ?? "")
  );
}

/** Слова «Цеха» поменялись - боты «Кодовых слов» подхватывают их сразу (общий источник: loadWorkshopWords). */
async function syncCodeWordBots(db: SupabaseClient, userId: string): Promise<void> {
  const { resyncWorkshopBots } = await import("./keyword-bots.server");
  await resyncWorkshopBots(db, userId);
}

async function admin(): Promise<SupabaseClient> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as SupabaseClient;
}

export type WorkshopListResult =
  { ok: true; drafts: WorkshopDraft[] } | { ok: false; error: "load" | "not_ready" };

/**
 * Сверяет заготовки с тем, что реально происходит (1.391):
 * - «в сборке»: партия готова - built; сбой, нет партии или воркер потерял партию - снова draft с пометкой сбоя;
 * - «Собрать» нажато (build_requested_at), а в очередь заготовка за полчаса так и не ушла - сбой с кнопкой «Собрать заново».
 */
async function syncBuilding(
  db: SupabaseClient,
  userId: string,
  rows: WorkshopDraftRow[],
): Promise<WorkshopDraftRow[]> {
  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString();
  const next = [...rows];

  // Просьба «Собрать» зависла: страница не вернулась довести её. Не оставляем «Производится» навсегда.
  for (const [i, row] of next.entries()) {
    if (row.status !== "draft" || !row.build_requested_at) continue;
    if (!isStaleRequest(row.build_requested_at, nowMs)) continue;
    const patch = { build_requested_at: null, last_error: "build_failed", updated_at: now };
    const { error } = await db
      .from("workshop_drafts")
      .update(patch)
      .eq("id", row.id)
      .eq("user_id", userId)
      .eq("status", "draft")
      .not("build_requested_at", "is", null);
    if (!error) next[i] = { ...row, ...patch } as WorkshopDraftRow;
  }

  const building = next.filter((r) => r.status === "building");
  if (!building.length) return next;
  // Партию, которую воркер взял и не закрыл, помечаем сбоем до сверки: заготовки не застрянут «в монтаже».
  await import("./stale-batches.server").then((m) => m.failStaleBatches(userId, nowMs));
  const ids = [
    ...new Set(building.map((r) => r.batch_id).filter((id): id is string => Boolean(id))),
  ];
  const statusById = new Map<string, string>();
  if (ids.length) {
    const { data, error } = await db
      .from("reel_batches")
      .select("id, status")
      .eq("user_id", userId)
      .in("id", ids);
    if (error) return next;
    for (const b of (data ?? []) as { id: string; status: string }[])
      statusById.set(b.id, b.status);
  }
  for (const [i, row] of next.entries()) {
    if (row.status !== "building") continue;
    // Партию ещё записывают (batch_id появится через секунду) - не трогаем свежие.
    if (!row.batch_id && !isStaleBuildingWithoutBatch(row.updated_at, row.created_at, nowMs))
      continue;
    const outcome = draftAfterBatch(row.batch_id ? statusById.get(row.batch_id) : null);
    if (outcome === "building") continue;
    const patch =
      outcome === "built"
        ? { status: "built", built_at: now, last_error: null, updated_at: now }
        : { status: "draft", batch_id: null, last_error: "build_failed", updated_at: now };
    const { error } = await db
      .from("workshop_drafts")
      .update(patch)
      .eq("id", row.id)
      .eq("user_id", userId)
      .eq("status", "building");
    if (!error) next[i] = { ...row, ...patch } as WorkshopDraftRow;
  }
  return next;
}

async function loadDrafts(db: SupabaseClient, userId: string): Promise<WorkshopListResult> {
  const since = new Date(Date.now() - WORKSHOP_BUILT_SHOW_MS).toISOString();
  const read = (columns: string) =>
    db
      .from("workshop_drafts")
      .select(columns)
      .eq("user_id", userId)
      .or(`status.neq.built,built_at.gte.${since}`)
      .order("created_at", { ascending: false })
      .limit(WORKSHOP_DRAFTS_MAX + 40);
  let { data, error } = await read(COLUMNS_RESUME);
  // До миграции 0082 поля «нажато Собрать» нет: читаем как раньше.
  if (error && missingResumeColumn(error)) ({ data, error } = await read(COLUMNS));
  // До миграции 0083 поля «вид текста» нет: читаем без него, вид прежний.
  if (error && missingTextStyleColumn(error)) {
    ({ data, error } = await read(COLUMNS_RESUME_NO_TEXT_STYLE));
    if (error && missingResumeColumn(error)) ({ data, error } = await read(COLUMNS_NO_TEXT_STYLE));
  }
  if (error) return { ok: false, error: missingTable(error) ? "not_ready" : "load" };
  const rows = await syncBuilding(db, userId, (data ?? []) as unknown as WorkshopDraftRow[]);
  return { ok: true, drafts: rows.map(draftFromRow) };
}

/** Заготовки цеха: несобранные, в сборке и собранные за сутки. */
export const listWorkshopDrafts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<WorkshopListResult> => {
    try {
      return await loadDrafts(await admin(), context.userId);
    } catch (e) {
      console.error("workshop drafts load failed", e instanceof Error ? e.message : e);
      return { ok: false, error: "load" };
    }
  });

export type WorkshopPlayback =
  | { state: "draft" | "pending" | "failed" | "unavailable" }
  | { state: "ready"; url: string; outputId?: string; scheduledFor?: string | null; hookText?: string | null };

/** Read the result of one authenticated chat build, without changing its state. */
export const getWorkshopPlayback = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ id: ID }).parse(data))
  .handler(async ({ data, context }): Promise<WorkshopPlayback> => {
    const db = await admin();
    const { data: draft, error: draftError } = await db
      .from("workshop_drafts")
      .select("status,batch_id,last_error,hook_text")
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (draftError || !draft) return { state: "unavailable" };
    if (draft.status === "draft") return { state: draft.last_error ? "failed" : "draft" };
    if (!draft.batch_id) return draft.status === "building" ? { state: "pending" } : { state: "unavailable" };
    const { data: batch, error: batchError } = await db
      .from("reel_batches")
      .select("status")
      .eq("id", draft.batch_id)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (batchError || !batch) return { state: "unavailable" };
    if (batch.status === "failed") return { state: "failed" };
    if (batch.status !== "ready") return { state: "pending" };

    // The chat builds one draft per request. A multi-output workshop batch must not
    // attach an arbitrary sibling to this message.
    const { data: rows, error: outputsError } = await db
      .from("reel_batch_outputs")
      .select("id, object_path, scheduled_for")
      .eq("batch_id", draft.batch_id)
      .limit(2);
    if (outputsError || rows?.length !== 1 || !rows[0]?.object_path) return { state: "unavailable" };
    const { data: signed, error: signingError } = await db.storage
      .from("reel-ready-videos")
      .createSignedUrl(rows[0].object_path, 3600);
    return !signingError && signed?.signedUrl
      ? {
          state: "ready",
          url: signed.signedUrl,
          ...(typeof rows[0].id === "string" ? { outputId: rows[0].id } : {}),
          scheduledFor: (rows[0].scheduled_for as string | null | undefined) ?? null,
          ...(typeof draft.hook_text === "string" && draft.hook_text.trim() ? { hookText: draft.hook_text.trim() } : {}),
        }
      : { state: "unavailable" };
  });

const briefSchema = z.object({
  niche: z.enum(NICHE_IDS).nullable(),
  nicheSubtype: z.string().max(200).default(""),
  codeWord: z.string().max(60).default(""),
  product: z.string().max(200).default(""),
  audience: z.string().max(200).default(""),
  tone: z.enum(["ty", "vy"]).default("ty"),
  notes: z.array(z.string().max(300)).max(5).default([]),
  about: z.string().max(ABOUT_MAX).default(""),
  lang: z.enum(["ru", "en"]).default("ru"),
});

const addSchema = z.object({
  requestId: ID.optional(),
  nativeReview: z.literal(true).optional(),
  captionBrief: briefSchema
    .extend({ accountId: productionTextAccountId, manualScenario: z.literal(true).optional() })
    .refine((data) => !data.manualScenario || data.accountId === null, "Invalid manual caption source")
    .optional(),
  items: z
    .array(
      z.object({
        path: z.string().min(1).max(700),
        name: z.string().min(1).max(255),
        size: z
          .number()
          .int()
          .positive()
          .max(500 * 1024 * 1024),
        contentType: z
          .string()
          .max(100)
          .refine(
            (t) => t.startsWith("video/") || (IMAGE_TYPES as readonly string[]).includes(t),
            "Unsupported type",
          ),
        hookText: z.string().max(600).default(""),
        caption: z.string().max(4400).default(""),
        codeWord: z.string().max(60).default(""),
        reward: z.string().max(200).default(""),
        /** Фон и выравнивание текста; нет - прежний вид. */
        textStyle: textStyleSchema.optional(),
      }),
    )
    .min(1)
    .max(WORKSHOP_ADD_MAX),
  /** «Собрать» с автопринятием: заготовки уйдут в сборку сами, даже если страницу перезагрузят (0082). */
  buildRequested: z.boolean().optional(),
  /** Scoped manual texts do not get global descriptions/CTA after creation. */
  skipAutofill: z.boolean().optional(),
}).refine((data) => !data.nativeReview || (data.requestId && data.skipAutofill && !data.buildRequested &&
  (!data.captionBrief || data.captionBrief.accountId === null || typeof data.captionBrief.accountId === "string" || data.captionBrief.manualScenario) && data.items.every((item) => !item.codeWord && !item.reward)), "Invalid native review request");

export type WorkshopMutationResult =
  | { ok: true; drafts: WorkshopDraft[]; createdIds?: string[] }
  | { ok: false; error: string; code?: "not_ready" | "limit" | "not_found" };

/** Добавляет заготовки из своих подложек. Файл не копируется: строка ссылается на подложку. */
export const addWorkshopDrafts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => addSchema.parse(d))
  .handler(async ({ data, context }): Promise<WorkshopMutationResult> => {
    const userId = context.userId;
    const paths = data.items.map((it) => it.path);
    if (paths.some((path) => !path.startsWith(`${userId}/`) || path.includes(".."))) {
      return { ok: false, error: "Не удалось подтвердить владельца подложки." };
    }
    if (data.requestId && new Set(paths).size !== paths.length)
      return { ok: false, error: "Выбери каждую подложку один раз." };
    const requestIds = data.requestId ? workshopRequestIds(userId, "simple", data.requestId, paths, data.nativeReview) : null;
    return prepareWorkshopRequest(requestIds, async () => {
    const db = await admin();
    if (requestIds) {
      const previous = await readWorkshopRequest(db, userId, requestIds, COLUMNS, "simple");
      if ("ready" in previous) return { ok: true, createdIds: requestIds, drafts: previous.ready.map(draftFromRow) };
      if ("error" in previous) return { ok: false, error: "Не удалось проверить черновики. Попробуй ещё раз." };
    }
    const { count, error: countError } = await db
      .from("workshop_drafts")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .neq("status", "built");
    if (countError) {
      return missingTable(countError)
        ? { ok: false, error: "Производство ещё обновляется. Попробуй через пару минут.", code: "not_ready" }
        : { ok: false, error: "Не удалось добавить заготовки. Попробуй ещё раз." };
    }
    if ((count ?? 0) + data.items.length > WORKSHOP_DRAFTS_MAX) {
      return {
        ok: false,
        error: `В производстве можно держать до ${WORKSHOP_DRAFTS_MAX} заготовок. Собери или удали лишние.`,
        code: "limit",
      };
    }
    const captions: string[] = [];
    if (data.captionBrief) {
      const supplied = data.captionBrief;
      const brief = typeof supplied.accountId === "string" || supplied.manualScenario
        ? { ...supplied, niche: null, nicheSubtype: "", about: "", notes: [], codeWord: "" }
        : supplied;
      const { loadProductionTextContext, productionTextContextError } =
        await import("./production-text-context.server");
      const scoped = await loadProductionTextContext(db, userId, brief, "hook");
      const issue = productionTextContextError(scoped, brief.lang);
      if (issue) return { ok: false, error: issue };
      const { generateDraftExtras } = await import("./niche-hooks.server");
      try {
        const pending = data.items.flatMap((it, i) => {
          const hook = cleanHookText(it.hookText);
          return (data.nativeReview || !it.caption.trim()) && hook ? [{ i, hook }] : [];
        });
        for (let i = 0; i < pending.length; i += WORKSHOP_AUTOFILL_BATCH) {
          const part = pending.slice(i, i + WORKSHOP_AUTOFILL_BATCH);
          const extras = await generateDraftExtras(
            { ...brief, unpack: scoped.unpack, promptContext: scoped.promptContext },
            part.map(({ hook }) => ({ hook })),
            { preparedCaption: true },
          );
          if (extras.length === part.length) extras.forEach((extra, j) => {
            captions[part[j]!.i] = extra.caption;
          });
        }
      } catch {
        // Keep the editable draft available when the caption service is offline.
        console.warn("Workshop caption generation unavailable");
      }
    }
    const rows = data.items.map((it, i) => ({
      id: requestIds?.[i] ?? crypto.randomUUID(),
      user_id: userId,
      object_path: it.path,
      file_name: it.name,
      file_size: it.size,
      content_type: it.contentType,
      hook_text: cleanHookText(it.hookText),
      caption: cleanCaption(captions[i]?.trim() || it.caption || ""),
      ...cleanDraftPatch({ codeWord: it.codeWord, reward: it.reward }),
      ...(data.captionBrief || data.skipAutofill ? { autofill_done: true } : {}),
      ...(data.nativeReview
        ? { text_style: withNativeWorkshopReview(it.textStyle ? resolveTextStyle(it.textStyle, "simple") : undefined) }
        : textStyleColumn(it.textStyle, "simple")),
    }));
    const requested = data.buildRequested && !data.captionBrief ? { build_requested_at: new Date().toISOString() } : {};
    let { error } = await db
      .from("workshop_drafts")
      .insert(rows.map((r) => ({ ...r, ...requested })));
    // До миграции 0082 поля нет: добавляем как раньше, без пометки.
    if (error && missingResumeColumn(error)) ({ error } = await db.from("workshop_drafts").insert(rows));
    if (error) {
      if (error.code === "23505" && requestIds) {
        const previous = await readWorkshopRequest(db, userId, requestIds, COLUMNS, "simple");
        if ("ready" in previous) return { ok: true, createdIds: requestIds, drafts: previous.ready.map(draftFromRow) };
      }
      console.error("workshop drafts insert failed", error.message);
      return { ok: false, error: "Не удалось добавить заготовки. Попробуй ещё раз." };
    }
    if (data.items.some((it) => it.codeWord.trim())) await syncCodeWordBots(db, userId);
    const list = await loadDrafts(db, userId);
    if (list.ok) return { ...list, createdIds: rows.map((row) => row.id) };
    if (requestIds) {
      const saved = await readWorkshopRequest(db, userId, requestIds, COLUMNS, "simple");
      if ("ready" in saved) return { ok: true, createdIds: requestIds, drafts: saved.ready.map(draftFromRow) };
    }
    return { ok: false, error: "Не удалось обновить производство. Попробуй ещё раз." };
    });
  });

const updateSchema = z.object({
  id: ID,
  hookText: z.string().max(600).optional(),
  caption: z.string().max(4400).optional(),
  codeWord: z.string().max(60).optional(),
  reward: z.string().max(200).optional(),
});

/** Правка заготовки: текст на видео, описание, кодовое слово, что получит подписчик. Только до сборки. */
export const updateWorkshopDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => updateSchema.parse(d))
  .handler(
    async ({
      data,
      context,
    }): Promise<{ ok: true; draft: WorkshopDraft } | { ok: false; error: string }> => {
      const db = await admin();
      // Сценарная заготовка (0057) хранит 3 абзаца через пустую строку - чистим по её правилам.
      const { data: current } = await db
        .from("workshop_drafts")
        .select("reel_style")
        .eq("id", data.id)
        .eq("user_id", context.userId)
        .maybeSingle();
      const style =
        (current as { reel_style?: string } | null)?.reel_style === "scenario"
          ? "scenario"
          : "simple";
      const patch = cleanDraftPatch(data, style);
      const { data: row, error } = await db
        .from("workshop_drafts")
        .update({ ...patch, last_error: null, updated_at: new Date().toISOString() })
        .eq("id", data.id)
        .eq("user_id", context.userId)
        .eq("status", "draft")
        .is(NATIVE_REVIEW_COLUMN, null)
        .select(COLUMNS)
        .maybeSingle();
      if (error || !row)
        return {
          ok: false,
          error: "Не удалось сохранить. Ролик уже собирается или заготовки нет.",
        };
      if (data.codeWord !== undefined) await syncCodeWordBots(db, context.userId);
      return { ok: true, draft: draftFromRow(row as WorkshopDraftRow) };
    },
  );

/** Удаляет заготовку (подложка остаётся в «Твоих подложках»). Собирающуюся удалить нельзя. */
const nativeDraftVersion = z.string().datetime({ offset: true }).nullable();
const nativeDraftSave = z.object({
  id: ID,
  style: z.enum(["simple", "scenario"]),
  expectedUpdatedAt: nativeDraftVersion,
  hookText: z.string().max(SCENARIO_TEXT_MAX),
  caption: z.string().max(SCENARIO_CAPTION_MAX),
  textStyle: textStyleSchema.optional(),
}).strict().refine(({ style, hookText }) => style !== "simple" || hookText.length <= HOOK_TEXT_MAX,
  "Headline is too long");

/** Store the native review's unmodified text, with a compare-and-set lock.
 * Legacy editors keep their existing cleanDraftPatch semantics. */
export const saveNativeWorkshopReview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => nativeDraftSave.parse(data))
  .handler(async ({ data, context }): Promise<{ ok: true; draft: WorkshopDraft } | { ok: false; reason: "changed" | "failure" }> => {
    const db = await admin();
    const previous = data.expectedUpdatedAt ? Date.parse(data.expectedUpdatedAt) : 0;
    const updated_at = new Date(Math.max(Date.now(), previous + 1)).toISOString();
    const base = db.from("workshop_drafts").update({
      hook_text: data.hookText, caption: data.caption, updated_at,
      ...(data.textStyle ? { text_style: withNativeWorkshopReview(resolveTextStyle(data.textStyle, data.style)) } : {}),
    }).eq("id", data.id).eq("user_id", context.userId).eq("status", "draft").eq("reel_style", data.style)
      .eq(NATIVE_REVIEW_COLUMN, NATIVE_REVIEW_MARKER);
    const scoped = data.style === "simple" ? base.eq("code_word", "").eq("code_word_reward", "") : base;
    const query = data.expectedUpdatedAt === null ? scoped.is("updated_at", null) : scoped.eq("updated_at", data.expectedUpdatedAt);
    const { data: row, error } = await query.select(COLUMNS).maybeSingle();
    if (error) return { ok: false, reason: "failure" };
    if (!row) return { ok: false, reason: "changed" };
    return { ok: true, draft: draftFromRow(row as WorkshopDraftRow) };
  });

export const deleteWorkshopDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: ID }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: boolean; error?: string }> => {
    const db = await admin();
    const { data: rows, error } = await db
      .from("workshop_drafts")
      .delete()
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .neq("status", "building")
      .select("id");
    if (error || !rows?.length) return { ok: false, error: "Не удалось удалить заготовку." };
    await syncCodeWordBots(db, context.userId);
    return { ok: true };
  });

const buildSchema = z.object({
  ids: z.array(ID).min(1).max(WORKSHOP_DRAFTS_MAX),
  niche: z.enum(NICHE_IDS).nullable(),
  lang: z.enum(["ru", "en"]),
  /** Режим выхода и музыка для собираемых роликов (0060). Свой выбор заготовки - в perDraft. */
  videoOptions: z.unknown().optional(),
  perDraft: z.record(z.string().uuid(), z.unknown()).optional(),
  approvedScenarios: z.record(ID, reviewedWorkshopScenario).optional(),
  approvedHeadlines: z.record(ID, reviewedWorkshopHeadline).optional(),
  nativeDraftVersions: z.record(ID, nativeDraftVersion).optional(),
}).refine(({ ids, approvedScenarios, approvedHeadlines, nativeDraftVersions }) =>
  Object.keys(approvedScenarios ?? {}).every((id) => ids.includes(id) && !approvedHeadlines?.[id]) &&
  Object.keys(approvedHeadlines ?? {}).every((id) => ids.includes(id)) &&
  (!nativeDraftVersions || (
    ids.every((id) => Object.hasOwn(nativeDraftVersions, id) && (approvedHeadlines?.[id] || approvedScenarios?.[id])) &&
    Object.keys(nativeDraftVersions).every((id) => ids.includes(id))
  )), "Invalid approved draft IDs");

export type WorkshopBuildResult =
  | {
      ok: true;
      built: number;
      drafts: WorkshopDraft[];
      /** Часть заготовок не ушла в сборку: id и причина (остальные ушли). */
      skipped?: { id: string; reason: WorkshopBuildReason }[];
    }
  | {
      ok: false;
      error: string;
      /** Короткий код причины отказа - его же пишем в лог сервера. */
      reason: WorkshopBuildReason;
      paymentRequired?: true;
      unpackRequired?: true;
      built?: number;
      drafts?: WorkshopDraft[];
      skipped?: { id: string; reason: WorkshopBuildReason }[];
    };

/** Отказ сборки в лог сервера: кто (первые 8 символов id), сколько заготовок и почему. Без текстов и секретов. */
function logBuildRefused(userId: string, reason: WorkshopBuildReason, count: number, detail?: string) {
  console.warn(
    "[workshop-build] refused " +
      JSON.stringify({ user: userId.slice(0, 8), reason, drafts: count, ...(detail ? { detail } : {}) }),
  );
}

/**
 * «Собрать ролик»: заготовки уходят в обычную очередь сборки (по WORKSHOP_BUILD_CHUNK в партии).
 * Готовый ролик воркер кладёт в «Мой контент», как любой ролик с заголовком.
 */
export const buildWorkshopDrafts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => buildSchema.parse(d))
  .handler(async ({ data, context }): Promise<WorkshopBuildResult> => {
    const userId = context.userId;
    const { requireUnpack } = await import("./unpack.server");
    const blocked = await requireUnpack(userId, data.lang);
    if (blocked) {
      // Без «Распаковки» заготовки не соберутся: пометка «нажато Собрать» не должна держать их в «Производится».
      const { error: clearError } = await (await admin())
        .from("workshop_drafts")
        .update({ build_requested_at: null })
        .eq("user_id", userId)
        .eq("status", "draft")
        .in("id", [...new Set(data.ids)]);
      if (clearError && !missingResumeColumn(clearError)) console.error("workshop requested clear failed");
      logBuildRefused(userId, "unpack_required", data.ids.length);
      return { ok: false, error: blocked.error, reason: "unpack_required", unpackRequired: true };
    }

    const db = await admin();
    let ids = [...new Set(data.ids)];
    const skipped: { id: string; reason: WorkshopBuildReason }[] = [];
    // Без подписки на подложку один ролик: заготовки на уже использованные подложки не тянут за собой остальные.
    {
      const { hasActiveSubscription } = await import("./subscription");
      const { COUNTED_BATCH_STATUSES } = await import("./demo-limit");
      const { data: profile } = await db
        .from("profiles")
        .select("subscription_status, subscription_expires_at")
        .eq("user_id", userId)
        .maybeSingle();
      if (!hasActiveSubscription(profile)) {
        const { data: counted } = await db
          .from("reel_batches")
          .select("id, kind")
          .eq("user_id", userId)
          .in("status", [...COUNTED_BATCH_STATUSES]);
        const countedIds = (counted ?? [])
          .filter((row: { kind?: string | null }) => row.kind !== "cuts")
          .map((row: { id: string }) => row.id);
        let usedPaths: string[] = [];
        if (countedIds.length) {
          const { data: usedAssets } = await db
            .from("reel_batch_assets")
            .select("object_path")
            .in("batch_id", countedIds);
          usedPaths = (usedAssets ?? []).map((row: { object_path: string }) => row.object_path);
        }
        const { data: candidates } = await db
          .from("workshop_drafts")
          .select("id, object_path")
          .eq("user_id", userId)
          .eq("status", "draft")
          .in("id", ids);
        const byId = new Map(
          ((candidates ?? []) as { id: string; object_path: string }[]).map((r) => [r.id, r.object_path]),
        );
        const split = splitReusedBackings(
          ids.flatMap((id) => (byId.has(id) ? [{ id, path: byId.get(id) as string }] : [])),
          usedPaths,
        );
        if (split.reused.length) {
          const reusedSet = new Set(split.reused);
          for (const id of split.reused) skipped.push({ id, reason: "hooks_limit" });
          ids = ids.filter((id) => !reusedSet.has(id));
          const { error: clearError } = await db
            .from("workshop_drafts")
            .update({ build_requested_at: null })
            .eq("user_id", userId)
            .eq("status", "draft")
            .in("id", split.reused);
          if (clearError && !missingResumeColumn(clearError)) console.error("workshop requested clear failed");
          logBuildRefused(userId, "hooks_limit", split.reused.length, "backing already built, no subscription");
          if (!ids.length) {
            const list = await loadDrafts(db, userId);
            const { DEMO_HOOK_LIMIT_MESSAGE } = await import("./demo-limit");
            return {
              ok: false,
              error: DEMO_HOOK_LIMIT_MESSAGE,
              reason: "hooks_limit",
              paymentRequired: true,
              skipped,
              ...(list.ok ? { drafts: list.drafts } : {}),
            };
          }
        }
      }
    }
    const now = () => new Date().toISOString();
    const rows: WorkshopDraftRow[] = [];
    const approved = data.approvedScenarios ?? {};
    const headlines = data.approvedHeadlines ?? {};
    const plainIds = ids.filter((id) => !approved[id] && !headlines[id]);
    const performClaim = async (idsToClaim: string[], reviewId?: string) => {
      if (!idsToClaim.length) return;
      const scenario = reviewId ? approved[reviewId] : undefined;
      const headline = reviewId ? headlines[reviewId] : undefined;
      const review = scenario ?? headline;
      const patch = {
        status: "building", last_error: null, updated_at: now(),
        ...(review ? { hook_text: review.hookText, caption: review.caption } : {}),
        ...(headline ? { autofill_done: true } : {}),
      };
      const claim = (values: Record<string, unknown>) => {
        const base = db.from("workshop_drafts").update(values)
          .eq("user_id", userId).eq("status", "draft").in("id", idsToClaim);
        // The content the user just approved is saved in the same statement as
        // the owner's draft->building claim. A stale blur/save cannot win it.
        const style = scenario
          ? base.eq("reel_style", "scenario")
          : headline ? base.eq("reel_style", "simple").eq("code_word", "").eq("code_word_reward", "")
          : base.neq("reel_style", "scenario").neq("hook_text", "");
        const expected = reviewId ? data.nativeDraftVersions?.[reviewId] : undefined;
        const native = expected === undefined ? style.is(NATIVE_REVIEW_COLUMN, null)
          : style.eq(NATIVE_REVIEW_COLUMN, NATIVE_REVIEW_MARKER);
        return (expected === undefined ? native
          : expected === null ? native.is("updated_at", null)
          : native.eq("updated_at", expected)).select(COLUMNS);
      };
      let { data: claimed, error } = await claim({ ...patch, build_requested_at: null });
      if (error && missingResumeColumn(error)) ({ data: claimed, error } = await claim(patch));
      if (error) {
        logBuildRefused(userId, "claim_failed", idsToClaim.length, String(error.code ?? "db"));
        for (const id of idsToClaim) skipped.push({ id, reason: "claim_failed" });
        return;
      }
      const returned = (claimed ?? []) as WorkshopDraftRow[];
      rows.push(...returned);
      const selected = new Set(returned.map(({ id }) => id));
      for (const id of idsToClaim)
        if (!selected.has(id)) skipped.push({ id, reason: "nothing_to_build" });
    };
    await performClaim(plainIds);
    for (const id of ids) if (approved[id] || headlines[id]) await performClaim([id], id);
    if (!rows.length) {
      logBuildRefused(userId, "nothing_to_build", ids.length, "not in draft status or empty text");
      const latest = data.nativeDraftVersions
        ? await db.from("workshop_drafts").select(COLUMNS).eq("user_id", userId).in("id", ids)
        : null;
      return {
        ok: false,
        error: skipped.some((s) => s.reason === "claim_failed")
          ? "Не удалось начать сборку. Попробуй ещё раз."
          : data.nativeDraftVersions
            ? data.lang === "en" ? "A draft changed or is already rendering. Reopen it to review the current version."
              : "Черновик изменился или уже ушёл в сборку. Открой его снова, чтобы проверить текущую версию."
            : "Проверь текст и описание в черновике, затем подтверди сборку.",
        reason: skipped.some((s) => s.reason === "claim_failed") ? "claim_failed" : "nothing_to_build",
        ...(latest?.data ? { drafts: (latest.data as unknown as WorkshopDraftRow[]).map(draftFromRow) } : {}),
        skipped,
      };
    }
    // Порядок как на экране.
    const order = new Map(data.ids.map((id, i) => [id, i]));
    rows.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));

    const release = async (ids: string[], lastError: string | null) => {
      if (!ids.length) return;
      const back = (patch: Record<string, unknown>) =>
        db.from("workshop_drafts").update(patch).eq("user_id", userId).in("id", ids);
      const base = { status: "draft", batch_id: null, last_error: lastError, updated_at: now() };
      const { error } = await back({ ...base, build_requested_at: null });
      if (error && missingResumeColumn(error)) await back(base);
    };

    const { queueRegularReelBatch } = await import("./reel-batches.functions");
    const optionsFor = (id: string) => parseVideoOptions(data.perDraft?.[id]) ?? parseVideoOptions(data.videoOptions);
    let built = 0;
    // Сценарные (0057) и обычные заготовки - разные партии: у партии один вид роликов.
    const scenarioRows = rows.filter((r) => r.reel_style === "scenario");
    const simpleRows = rows.filter((r) => r.reel_style !== "scenario");
    const chunks = [
      ...buildChunks(simpleRows, WORKSHOP_BUILD_CHUNK),
      ...buildChunks(scenarioRows, WORKSHOP_BUILD_CHUNK),
    ].filter((c) => c.length);
    for (const [i, chunk] of chunks.entries()) {
      const scenario = chunk[0]?.reel_style === "scenario";
      const res = await queueRegularReelBatch({
        supabase: context.supabase as never,
        userId,
        niche: data.niche,
        lang: data.lang,
        ...(scenario ? { style: "scenario" as const, reviewedWorkshopScenario: true } : {}),
        assets: chunk.map((r) => {
          if (scenario) {
            return {
              path: r.object_path,
              name: r.file_name,
              size: Number(r.file_size),
              contentType: r.content_type,
              hookText: r.hook_text ?? "",
              scenarioCaption: r.caption ?? "",
              videoOptions: optionsFor(r.id),
              textStyle: serializeTextStyle(r.text_style, "scenario"),
            };
          }
          const word = r.code_word ?? "";
          const reward = r.code_word_reward ?? "";
          const reviewed = headlines[r.id];
          const caption = reviewed ? reviewed.caption : cleanCaption(r.caption);
          return {
            path: r.object_path,
            name: r.file_name,
            size: Number(r.file_size),
            contentType: r.content_type,
            hookText: reviewed ? reviewed.hookText : cleanHookText(r.hook_text),
            ...(word ? { codeWord: word } : {}),
            ...(word && reward ? { codeWordReward: reward } : {}),
            ...(caption ? { postCaption: caption } : {}),
            videoOptions: optionsFor(r.id),
            textStyle: hasNativeWorkshopReview(r.text_style) ? resolveTextStyle(r.text_style, "simple") : serializeTextStyle(r.text_style, "simple"),
          };
        }),
      });
      if (!res.ok) {
        // Эта и следующие партии не ушли - заготовки снова ждут сборки (без пометки сбоя: ролик не собирался).
        await release(
          chunks
            .slice(i)
            .flat()
            .map((r) => r.id),
          null,
        );
        const list = await loadDrafts(db, userId);
        logBuildRefused(
          userId,
          res.paymentRequired ? "payment_required" : "queue_refused",
          chunks.slice(i).flat().length,
          res.error.slice(0, 80),
        );
        return {
          ok: false,
          error: res.error,
          reason: res.paymentRequired ? ("payment_required" as const) : ("queue_refused" as const),
          ...(res.paymentRequired ? { paymentRequired: true as const } : {}),
          ...(skipped.length ? { skipped } : {}),
          built,
          ...(list.ok ? { drafts: list.drafts } : {}),
        };
      }
      await db
        .from("workshop_drafts")
        .update({ batch_id: res.id, updated_at: now() })
        .eq("user_id", userId)
        .in(
          "id",
          chunk.map((r) => r.id),
        );
      built += chunk.length;
    }
    const list = await loadDrafts(db, userId);
    return { ok: true, built, drafts: list.ok ? list.drafts : [], ...(skipped.length ? { skipped } : {}) };
  });



/**
 * Дописывает пустые поля заготовок: кодовое слово, «что получит подписчик» и описание с призывом.
 * Тем же генератором, что и тексты на видео. Уже заполненное (в том числе руками) не трогаем:
 * каждое поле пишется только если оно в базе всё ещё пустое. Один раз на заготовку (autofill_done).
 */
export const fillWorkshopDrafts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => briefSchema.parse(d))
  .handler(async ({ data, context }): Promise<WorkshopListResult> => {
    const userId = context.userId;
    const db = await admin();
    const { data: pending, error } = await db
      .from("workshop_drafts")
      .select(COLUMNS)
      .eq("user_id", userId)
      .eq("status", "draft")
      .eq("autofill_done", false)
      .neq("reel_style", "scenario")
      .is(NATIVE_REVIEW_COLUMN, null)
      .order("created_at", { ascending: true })
      .limit(WORKSHOP_AUTOFILL_BATCH);
    if (error) return { ok: false, error: missingTable(error) ? "not_ready" : "load" };
    const rows = (pending ?? []) as WorkshopDraftRow[];
    if (rows.length) {
      const need = rows.filter(
        (r) => !(r.code_word ?? "") || !(r.code_word_reward ?? "") || !(r.caption ?? "").trim(),
      );
      let raw: { codeWord: string; reward: string; caption: string }[] = [];
      if (need.length) {
        try {
          const { loadUnpackProfile } = await import("./unpack.server");
          const { generateDraftExtras } = await import("./niche-hooks.server");
          const unpack = await loadUnpackProfile(userId);
          raw = await generateDraftExtras(
            {
              niche: data.niche,
              nicheSubtype: cleanSubtype(data.niche ?? "", data.nicheSubtype),
              codeWord: data.codeWord,
              product: data.product,
              audience: data.audience,
              tone: data.tone,
              notes: data.notes,
              about: data.about,
              lang: data.lang,
              unpack,
            },
            need.map((r) => ({
              hook: cleanHookText(r.hook_text) || r.file_name,
              ...(r.code_word ? { codeWord: r.code_word } : {}),
            })),
          );
        } catch (e) {
          console.error(
            "workshop autofill generation failed, using fallback",
            e instanceof Error ? e.message : e,
          );
        }
      }
      // Призыв из экспресс-набора: ставим в описание, если в нём нет призыва с кодовым словом.
      // Пишется только в пустое описание (см. ниже), поэтому вписанное руками не затирается.
      const kitCta = await import("./author-unpack.server")
        .then((m) => m.loadConfirmedAuthorProfile(userId, db))
        .then((a) => (a?.draft ? (a.kit?.cta[0] ?? "") : ""))
        .catch(() => "");
      const now = new Date().toISOString();
      for (const [i, row] of need.entries()) {
        const extras = composeDraftExtras(raw[i], {
          lang: data.lang,
          tone: data.tone,
          keepWord: row.code_word ?? "",
          fallbackWord: data.codeWord,
        });
        // Если человек уже вписал своё слово или оффер, призыв в описании строим из его варианта.
        const reward = row.code_word_reward || extras.reward;
        const word = row.code_word || extras.codeWord;
        const baseCaption = composeDraftExtras(
          { codeWord: word, reward, caption: raw[i]?.caption ?? "" },
          { lang: data.lang, tone: data.tone, keepWord: word },
        ).caption;
        const caption =
          kitCta && !optionalCodeWord(word) && !baseCaption.includes(kitCta)
            ? `${baseCaption}\n\n${kitCta}`.trim()
            : baseCaption;
        const fields: [string, string][] = [
          ["code_word", extras.codeWord],
          ["code_word_reward", reward],
          ["caption", caption],
        ];
        for (const [col, value] of fields) {
          // Пишем, только если поле в базе всё ещё пустое: правка человека за это время не потеряется.
          await db
            .from("workshop_drafts")
            .update({ [col]: value, updated_at: now })
            .eq("id", row.id)
            .eq("user_id", userId)
            .eq("status", "draft")
            .eq(col, "");
        }
      }
      await db
        .from("workshop_drafts")
        .update({ autofill_done: true })
        .eq("user_id", userId)
        .in(
          "id",
          rows.map((r) => r.id),
        );
      await syncCodeWordBots(db, userId);
    }
    return loadDrafts(db, userId);
  });

/**
 * Режим выхода и музыка готового ролика («Цех»): выбор человека перекрывает выбор партии и общие
 * значения аккаунта. null - вернуться к значениям аккаунта. Только свой ролик, уже поставленный
 * в публикацию ролик не меняется (пост в очереди остаётся как был).
 */
export const setReelVideoOptions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ outputId: z.string().uuid(), options: z.unknown().nullable() }).parse(d),
  )
  .handler(async ({ data, context }): Promise<{ ok: true; options: VideoOptions | null } | { ok: false; error: string }> => {
    const db = await admin();
    const { data: out } = await db
      .from("reel_batch_outputs")
      .select("id, batch_id, publish_status")
      .eq("id", data.outputId)
      .maybeSingle();
    if (!out) return { ok: false, error: "Ролик не найден." };
    const { data: batch } = await db
      .from("reel_batches")
      .select("id")
      .eq("id", out.batch_id as string)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (!batch) return { ok: false, error: "Ролик не найден." };
    if (out.publish_status === "scheduled" || out.publish_status === "publishing" || out.publish_status === "published")
      return { ok: false, error: "Ролик уже в очереди публикации, настройки не изменить." };
    const options = serializeVideoOptions(parseVideoOptions(data.options));
    const { error } = await db
      .from("reel_batch_outputs")
      .update({ video_options: options } as never)
      .eq("id", data.outputId);
    if (error) {
      console.error("set video options failed", error.message);
      return { ok: false, error: "Не получилось сохранить. Попробуй ещё раз." };
    }
    return { ok: true, options };
  });
