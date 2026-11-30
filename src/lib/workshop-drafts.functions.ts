/**
 * «Цех»: серверные функции заготовок (0054). Писать в workshop_drafts может только сервер
 * (админ-клиент после проверки владельца). Сборка идёт через ту же очередь, что и
 * «Собрать ролики» (queueRegularReelBatch): демо-лимит, распаковка и воркер - как раньше.
 */
import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { NICHE_IDS } from "./cabinet-content";
import { IMAGE_TYPES } from "./upload-queue";
import {
  WORKSHOP_ADD_MAX,
  WORKSHOP_BUILD_CHUNK,
  WORKSHOP_BUILT_SHOW_MS,
  WORKSHOP_DRAFTS_MAX,
  buildChunks,
  cleanCaption,
  cleanDraftPatch,
  cleanHookText,
  draftAfterBatch,
  draftFromRow,
  type WorkshopDraft,
  type WorkshopDraftRow,
} from "./workshop-drafts";

const COLUMNS =
  "id, object_path, file_name, file_size, content_type, hook_text, caption, code_word, code_word_reward, status, batch_id, last_error, built_at, created_at, updated_at";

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

async function admin(): Promise<SupabaseClient> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as SupabaseClient;
}

export type WorkshopListResult =
  { ok: true; drafts: WorkshopDraft[] } | { ok: false; error: "load" | "not_ready" };

/** Сверяет заготовки «в сборке» с партиями: готово - built, сбой или партии нет - снова draft. */
async function syncBuilding(
  db: SupabaseClient,
  userId: string,
  rows: WorkshopDraftRow[],
): Promise<WorkshopDraftRow[]> {
  const building = rows.filter((r) => r.status === "building");
  if (!building.length) return rows;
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
    if (error) return rows;
    for (const b of (data ?? []) as { id: string; status: string }[])
      statusById.set(b.id, b.status);
  }
  const now = new Date().toISOString();
  const next = [...rows];
  for (const [i, row] of next.entries()) {
    if (row.status !== "building") continue;
    // Партию ещё записывают (batch_id появится через секунду) - не трогаем свежие.
    if (!row.batch_id && Date.now() - Date.parse(row.updated_at ?? row.created_at) < 10 * 60 * 1000)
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
  const { data, error } = await db
    .from("workshop_drafts")
    .select(COLUMNS)
    .eq("user_id", userId)
    .or(`status.neq.built,built_at.gte.${since}`)
    .order("created_at", { ascending: false })
    .limit(WORKSHOP_DRAFTS_MAX + 40);
  if (error) return { ok: false, error: missingTable(error) ? "not_ready" : "load" };
  const rows = await syncBuilding(db, userId, (data ?? []) as WorkshopDraftRow[]);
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

const addSchema = z.object({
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
      }),
    )
    .min(1)
    .max(WORKSHOP_ADD_MAX),
});

export type WorkshopMutationResult =
  | { ok: true; drafts: WorkshopDraft[] }
  | { ok: false; error: string; code?: "not_ready" | "limit" | "not_found" };

/** Добавляет заготовки из своих подложек. Файл не копируется: строка ссылается на подложку. */
export const addWorkshopDrafts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => addSchema.parse(d))
  .handler(async ({ data, context }): Promise<WorkshopMutationResult> => {
    const userId = context.userId;
    if (data.items.some((it) => !it.path.startsWith(`${userId}/`) || it.path.includes(".."))) {
      return { ok: false, error: "Не удалось подтвердить владельца подложки." };
    }
    const db = await admin();
    const { count, error: countError } = await db
      .from("workshop_drafts")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .neq("status", "built");
    if (countError) {
      return missingTable(countError)
        ? { ok: false, error: "Цех ещё обновляется. Попробуй через пару минут.", code: "not_ready" }
        : { ok: false, error: "Не удалось добавить заготовки. Попробуй ещё раз." };
    }
    if ((count ?? 0) + data.items.length > WORKSHOP_DRAFTS_MAX) {
      return {
        ok: false,
        error: `В цехе можно держать до ${WORKSHOP_DRAFTS_MAX} заготовок. Собери или удали лишние.`,
        code: "limit",
      };
    }
    const rows = data.items.map((it) => ({
      user_id: userId,
      object_path: it.path,
      file_name: it.name,
      file_size: it.size,
      content_type: it.contentType,
      hook_text: cleanHookText(it.hookText),
      caption: cleanCaption(it.caption),
      ...cleanDraftPatch({ codeWord: it.codeWord, reward: it.reward }),
    }));
    const { error } = await db.from("workshop_drafts").insert(rows);
    if (error) {
      console.error("workshop drafts insert failed", error.message);
      return { ok: false, error: "Не удалось добавить заготовки. Попробуй ещё раз." };
    }
    const list = await loadDrafts(db, userId);
    return list.ok ? list : { ok: false, error: "Не удалось обновить цех. Обнови страницу." };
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
      const patch = cleanDraftPatch(data);
      const db = await admin();
      const { data: row, error } = await db
        .from("workshop_drafts")
        .update({ ...patch, last_error: null, updated_at: new Date().toISOString() })
        .eq("id", data.id)
        .eq("user_id", context.userId)
        .eq("status", "draft")
        .select(COLUMNS)
        .maybeSingle();
      if (error || !row)
        return {
          ok: false,
          error: "Не удалось сохранить. Ролик уже собирается или заготовки нет.",
        };
      return { ok: true, draft: draftFromRow(row as WorkshopDraftRow) };
    },
  );

/** Удаляет заготовку (подложка остаётся в «Твоих подложках»). Собирающуюся удалить нельзя. */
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
    return { ok: true };
  });

const buildSchema = z.object({
  ids: z.array(ID).min(1).max(WORKSHOP_DRAFTS_MAX),
  niche: z.enum(NICHE_IDS).nullable(),
  lang: z.enum(["ru", "en"]),
});

export type WorkshopBuildResult =
  | { ok: true; built: number; drafts: WorkshopDraft[] }
  | {
      ok: false;
      error: string;
      paymentRequired?: true;
      unpackRequired?: true;
      built?: number;
      drafts?: WorkshopDraft[];
    };

/**
 * «Собрать ролик»: заготовки уходят в обычную очередь сборки (по WORKSHOP_BUILD_CHUNK в партии).
 * Готовый ролик воркер кладёт в «Библиотеку», как любой ролик с заголовком.
 */
export const buildWorkshopDrafts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => buildSchema.parse(d))
  .handler(async ({ data, context }): Promise<WorkshopBuildResult> => {
    const userId = context.userId;
    const { requireUnpack } = await import("./unpack.server");
    const blocked = await requireUnpack(userId, data.lang);
    if (blocked) return { ok: false, error: blocked.error, unpackRequired: true };

    const db = await admin();
    const now = () => new Date().toISOString();
    // Захватываем заготовки: draft -> building одним запросом, повторное нажатие их уже не возьмёт.
    const { data: claimed, error: claimError } = await db
      .from("workshop_drafts")
      .update({ status: "building", last_error: null, updated_at: now() })
      .eq("user_id", userId)
      .eq("status", "draft")
      .in("id", [...new Set(data.ids)])
      .neq("hook_text", "")
      .select(COLUMNS);
    if (claimError) return { ok: false, error: "Не удалось начать сборку. Попробуй ещё раз." };
    const rows = (claimed ?? []) as WorkshopDraftRow[];
    if (!rows.length)
      return { ok: false, error: "Нечего собирать: добавь текст на видео или обнови страницу." };
    // Порядок как на экране.
    const order = new Map(data.ids.map((id, i) => [id, i]));
    rows.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));

    const release = async (ids: string[], lastError: string | null) => {
      if (!ids.length) return;
      await db
        .from("workshop_drafts")
        .update({ status: "draft", batch_id: null, last_error: lastError, updated_at: now() })
        .eq("user_id", userId)
        .in("id", ids);
    };

    const { queueRegularReelBatch } = await import("./reel-batches.functions");
    let built = 0;
    const chunks = buildChunks(rows, WORKSHOP_BUILD_CHUNK);
    for (const [i, chunk] of chunks.entries()) {
      const res = await queueRegularReelBatch({
        supabase: context.supabase as never,
        userId,
        niche: data.niche,
        lang: data.lang,
        assets: chunk.map((r) => {
          const word = r.code_word ?? "";
          const reward = r.code_word_reward ?? "";
          const caption = cleanCaption(r.caption);
          return {
            path: r.object_path,
            name: r.file_name,
            size: Number(r.file_size),
            contentType: r.content_type,
            hookText: cleanHookText(r.hook_text),
            ...(word ? { codeWord: word } : {}),
            ...(word && reward ? { codeWordReward: reward } : {}),
            ...(caption ? { postCaption: caption } : {}),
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
        return {
          ok: false,
          error: res.error,
          ...(res.paymentRequired ? { paymentRequired: true as const } : {}),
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
    return { ok: true, built, drafts: list.ok ? list.drafts : [] };
  });
