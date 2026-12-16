import { funnelCopyKey, isFunnelSourcePath } from "./funnel-clean";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { parseVideoOptions } from "./video-mode";
import { textStyleColumn } from "./text-style";
import { NICHE_IDS, type NicheId } from "./cabinet-content";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { hasActiveSubscription } from "./subscription";
import {
  CODE_WORD_MAX,
  CODE_WORD_REWARD_MAX,
  HOOK_SCENARIO_MAX,
  HOOK_TEXT_MAX,
  hookForVideo,
  normalizeCodeWord,
  optionalReward,
} from "./hook-text";
import {
  SCENARIO_CAPTION_MAX,
  finalizeScenarioCaption,
  finalizeScenarioHook,
  type ReelStyle,
} from "./scenario-reels";
import { UPLOAD_MAX } from "./upload-limits";
import { cleanScenarioText, splitScenarioText } from "./scenario-samples";

/** Текст из нескольких абзацев (сценарий по образцам, 1.168). */
function isParagraphScenario(text: string | undefined): text is string {
  return splitScenarioText(text).length >= 2;
}
import { IMAGE_TYPES } from "./upload-queue";
import { REACH_SOURCE_BUCKET } from "./reach-section";
import { pathsNeedingCopy, sourceCopyPath } from "./source-reuse";
import {
  COUNTED_BATCH_STATUSES,
  DEMO_LIMIT_MESSAGE,
  canAcceptDemoAssets,
  checkFreeBatch,
  demoAssetsOverflowMessage,
  isDemoLimitError,
  remainingDemoVideos,
  usedVideosFromBatches,
} from "./demo-limit";

const inputSchema = z.object({
  assets: z
    .array(
      z.object({
        path: z.string().min(1).max(700),
        name: z.string().min(1).max(255),
        size: z
          .number()
          .int()
          .positive()
          .max(500 * 1024 * 1024),
        /** Видео или фото (JPG, PNG, WebP): воркер делает из фото ролик. */
        contentType: z
          .string()
          .max(100)
          .refine(
            (t) => t.startsWith("video/") || (IMAGE_TYPES as readonly string[]).includes(t),
            "Unsupported type",
          ),
        /** Хук, который человек утвердил на экране предпросмотра. */
        hookText: z.string().trim().min(1).max(HOOK_SCENARIO_MAX).optional(),
        /** Кодовое слово этого ролика, если выбрано. Без слова призыв в подпись не попадает. */
        codeWord: z
          .string()
          .trim()
          .min(1)
          .max(CODE_WORD_MAX * 2)
          .optional(),
        /** Что получит подписчик за слово (оффер в подписи). Колонка — миграция 0018. */
        codeWordReward: z
          .string()
          .trim()
          .max(CODE_WORD_REWARD_MAX * 2)
          .optional(),
        /** «Сценарные ролики»: подпись-история к этому ролику (уйдёт в reel_batch_outputs.caption, 0036). */
        scenarioCaption: z.string().trim().max(SCENARIO_CAPTION_MAX).optional(),
        /** Готовая подпись к посту (простые ролики): хук из чата приходит вместе со своей подписью. */
        postCaption: z.string().trim().max(SCENARIO_CAPTION_MAX).optional(),
        /** Режим выхода и музыка этого ролика («Цех», 0060). Нет - действуют значения аккаунта. */
        videoOptions: z.unknown().optional(),
        /** Фон и выравнивание текста на ролике (reel_batch_assets.text_style, 0083). */
        textStyle: z.unknown().optional(),
      }),
    )
    .min(1)
    .max(UPLOAD_MAX),
  niche: z.enum(NICHE_IDS).nullable(),
  lang: z.enum(["ru", "en"]),
  /** Простые (как раньше) или сценарные ролики. */
  style: z.enum(["simple", "scenario"]).default("simple"),
});

export type RegularBatchAsset = {
  path: string;
  name: string;
  size: number;
  contentType: string;
  hookText?: string | undefined;
  codeWord?: string | undefined;
  codeWordReward?: string | undefined;
  /** Только для style: "scenario". */
  scenarioCaption?: string | undefined;
  /** Готовая подпись к посту (простые ролики, в том числе из онбординга). */
  postCaption?: string | undefined;
  /** Выбор ролика: режим выхода и музыка (reel_batch_assets.video_options, 0060). */
  videoOptions?: unknown;
  /** Вид текста на ролике (0083); нет - прежний вид. */
  textStyle?: unknown;
};

export type QueueRegularReelBatchResult =
  { ok: true; id: string } | { ok: false; error: string; paymentRequired?: true };

type BatchDb = {
  from: (table: string) => any;
  storage: { from: (bucket: string) => any };
};

/** Удаляет пустую queued-партию, чтобы она не блокировала буфер автопилота. */
export async function discardQueuedBatch(userId: string, batchId: string): Promise<boolean> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const { data, error } = await supabaseAdmin
      .from("reel_batches")
      .delete()
      .eq("id", batchId)
      .eq("user_id", userId)
      .select("id");
    if (!error && (data?.length ?? 0) === 1) return true;
    if (error) console.error("discard queued batch failed", batchId, error.message ?? error);
    if (attempt === 3) return false;
    await new Promise((resolve) => setTimeout(resolve, attempt * 200));
  }
  return false;
}

/** Одна очередь роликов с заголовками: те же проверки тарифа, что у ручной сборки. */
export async function queueRegularReelBatch(args: {
  supabase: BatchDb;
  userId: string;
  assets: readonly RegularBatchAsset[];
  niche: NicheId | null;
  lang: "ru" | "en";
  /** false - не добавлять исходники в библиотеку (они уже там). */
  remember?: boolean;
  /**
   * Вид роликов: simple - как раньше, scenario - хук-история и своя подпись у каждой подложки
   * (asset.hookText + asset.scenarioCaption), без кодового слова. Это же поле берёт автопилот.
   */
  style?: ReelStyle;
  /** Only Workshop has a server-claimed, user-reviewed exact snapshot. */
  reviewedWorkshopScenario?: boolean;
}): Promise<QueueRegularReelBatchResult> {
  const { supabase, userId, niche, lang } = args;
  const scenario = args.style === "scenario";
  // У сценарных роликов нет кодового слова, а хук и подпись обязательны.
  const assets: RegularBatchAsset[] = scenario
    ? args.assets.map(({ codeWord: _w, codeWordReward: _r, postCaption: _p, ...asset }) => ({
        ...asset,
        // Сценарий по образцам (1.168): 3 абзаца через пустую строку - сохраняем абзацы как есть.
        hookText: args.reviewedWorkshopScenario
          ? asset.hookText
          : isParagraphScenario(asset.hookText)
            ? cleanScenarioText(asset.hookText)
            : finalizeScenarioHook(asset.hookText ?? ""),
        scenarioCaption: args.reviewedWorkshopScenario
          ? asset.scenarioCaption
          : finalizeScenarioCaption(asset.scenarioCaption ?? "", { keepMentions: true }),
      }))
    : args.assets.map((asset) => {
        const caption = (asset.postCaption ?? "").trim().slice(0, SCENARIO_CAPTION_MAX);
        return {
          ...asset,
          ...(caption ? { postCaption: caption } : { postCaption: undefined }),
          scenarioCaption: undefined,
        };
      });
  if (scenario && assets.some((asset) => !asset.hookText || !asset.scenarioCaption)) {
    return {
      ok: false,
      error: "У каждого ролика должны быть заголовок и описание. Напиши истории ещё раз.",
    };
  }
  if (!assets.length || assets.length > UPLOAD_MAX) {
    return { ok: false, error: "Не удалось поставить ролики в очередь. Попробуй ещё раз." };
  }
  if (assets.some((asset) => !asset.path.startsWith(`${userId}/`))) {
    return { ok: false, error: "Не удалось подтвердить владельца загруженных видео." };
  }

  // Лимит бесплатного тарифа: до пяти подложек суммарно (можно несколькими сборками), на каждую один заголовок или сценарий.
  // Ту же проверку делают триггеры в базе (миграция 0012).
  const { data: profile } = await supabase
    .from("profiles")
    .select("subscription_status, subscription_expires_at")
    .eq("user_id", userId)
    .maybeSingle();
  const active = hasActiveSubscription(profile);
  if (!active) {
    const { data: counted, error: countError } = await supabase
      .from("reel_batches")
      .select("id, source_count, status, kind")
      .eq("user_id", userId)
      .in("status", [...COUNTED_BATCH_STATUSES]);
    if (countError) {
      console.error("count reel batches failed", countError);
      return { ok: false, error: "Не удалось проверить подписку. Попробуй ещё раз." };
    }
    const usedVideos = usedVideosFromBatches(counted);
    // Подложки, на которые уже была сборка: бесплатно на каждую - один заголовок или один сценарий.
    const countedIds = (counted ?? [])
      .filter((row: { kind?: string | null }) => row.kind !== "cuts")
      .map((row: { id: string }) => row.id);
    let usedPaths: string[] = [];
    if (countedIds.length) {
      const { data: usedAssets, error: usedAssetsError } = await supabase
        .from("reel_batch_assets")
        .select("object_path")
        .in("batch_id", countedIds);
      if (usedAssetsError) {
        console.error("read used backings failed", usedAssetsError);
        return { ok: false, error: "Не удалось проверить подписку. Попробуй ещё раз." };
      }
      usedPaths = (usedAssets ?? []).map((row: { object_path: string }) => row.object_path);
    }
    const free = checkFreeBatch({
      active,
      usedVideos,
      usedPaths,
      incomingPaths: assets.map((asset) => asset.path),
    });
    if (!free.ok) return { ok: false, paymentRequired: true, error: free.error };
    const remaining = remainingDemoVideos(usedVideos);
    if (!canAcceptDemoAssets({ usedVideos, incoming: assets.length })) {
      return { ok: false, error: demoAssetsOverflowMessage(remaining) };
    }
  }

  // Сначала копируем исходники, и только потом пишем reel_batches. Иначе обрыв
  // запроса оставляет queued-партию без assets: воркер её не заберёт
  // (claim_reel_batch требует source_count = числу assets), а буфер автопилота
  // считает её работой в очереди и больше ничего не собирает.
  const { data: usedRows, error: usedError } = await supabase
    .from("reel_batch_assets")
    .select("object_path")
    .in(
      "object_path",
      assets.map((asset) => asset.path),
    );
  if (usedError) console.error("read used sources failed", usedError);
  const needCopy = pathsNeedingCopy(
    assets.map((asset) => asset.path),
    (usedRows ?? []).map((row: { object_path: string }) => row.object_path),
  );
  const bucket = supabase.storage.from(REACH_SOURCE_BUCKET);
  const copies: string[] = [];
  const objectPaths: string[] = [];
  for (const [i, asset] of assets.entries()) {
    if (!needCopy.has(i)) {
      objectPaths.push(asset.path);
      continue;
    }
    // Копия подложки из воронки сохраняет метку: первая сборка воронки - без водяного знака.
    const copyPath = isFunnelSourcePath(userId, asset.path)
      ? sourceCopyPath(userId, asset.name, funnelCopyKey())
      : sourceCopyPath(userId, asset.name);
    const { error: copyError } = await bucket.copy(asset.path, copyPath);
    if (copyError) {
      console.error("gallery source copy failed", copyError);
      if (copies.length) await bucket.remove(copies);
      return { ok: false, error: "Не нашли одну из подложек. Загрузи её ещё раз." };
    }
    copies.push(copyPath);
    objectPaths.push(copyPath);
  }

  const { data: batch, error: batchError } = await supabase
    .from("reel_batches")
    .insert({
      user_id: userId,
      source_count: assets.length,
      status: "queued",
      niche,
      lang,
      ...(scenario ? { reel_style: "scenario" } : {}),
    })
    .select("id")
    .single();
  if (scenario && batchError && isMissingColumn(batchError)) {
    // Миграция 0036 ещё не применена: молча собирать простые ролики нельзя.
    if (copies.length) await bucket.remove(copies);
    return { ok: false, error: "Сценарные ролики пока недоступны. Попробуй позже." };
  }
  if (isDemoLimitError(batchError)) {
    if (copies.length) await bucket.remove(copies);
    return { ok: false, paymentRequired: true, error: DEMO_LIMIT_MESSAGE };
  }
  if (batchError || !batch) {
    console.error("create reel batch failed", batchError);
    if (copies.length) await bucket.remove(copies);
    return { ok: false, error: "Не удалось поставить ролики в очередь. Попробуй ещё раз." };
  }

  const rows = assets.map((asset, i) => ({
    batch_id: batch.id,
    object_path: objectPaths[i]!,
    file_name: asset.name,
    file_size: asset.size,
    content_type: asset.contentType,
    ...(asset.hookText
      ? {
          hook_text:
            scenario && args.reviewedWorkshopScenario
              ? asset.hookText
              : scenario && isParagraphScenario(asset.hookText)
                ? cleanScenarioText(asset.hookText)
                : hookForVideo(asset.hookText, scenario ? HOOK_SCENARIO_MAX : HOOK_TEXT_MAX),
        }
      : {}),
    ...((scenario ? asset.scenarioCaption : asset.postCaption)
      ? { scenario_caption: (scenario ? asset.scenarioCaption : asset.postCaption) as string }
      : {}),
    ...(asset.codeWord ? { code_word: normalizeCodeWord(asset.codeWord) } : {}),
    ...(optionalReward(asset.codeWordReward)
      ? { code_word_reward: optionalReward(asset.codeWordReward) }
      : {}),
    ...(parseVideoOptions(asset.videoOptions) ? { video_options: parseVideoOptions(asset.videoOptions) } : {}),
    ...textStyleColumn(asset.textStyle, scenario ? "scenario" : "simple"),
  }));
  let { error: assetsError } = await supabase.from("reel_batch_assets").insert(rows);
  if (assetsError && isMissingColumn(assetsError) && rows.some((row) => "text_style" in row)) {
    // Миграция 0083 ещё не применена: ролики собираем в прежнем виде текста.
    console.error("reel_batch_assets.text_style missing, retrying without it");
    ({ error: assetsError } = await supabase
      .from("reel_batch_assets")
      .insert(rows.map(({ text_style: _skip, ...row }) => row)));
  }
  if (assetsError && isMissingColumn(assetsError) && rows.some((row) => "video_options" in row)) {
    // Миграция 0060 ещё не применена: ролики собираем с настройками аккаунта.
    console.error("reel_batch_assets.video_options missing, retrying without it");
    ({ error: assetsError } = await supabase
      .from("reel_batch_assets")
      .insert(rows.map(({ video_options: _skip, ...row }) => row)));
  }
  if (
    assetsError &&
    isMissingColumn(assetsError) &&
    rows.some((row) => "code_word_reward" in row)
  ) {
    // Миграция 0018 ещё не применена: сборку создаём без оффера, поле в кабинете будет недоступно.
    console.error("reel_batch_assets.code_word_reward missing, retrying without rewards");
    ({ error: assetsError } = await supabase
      .from("reel_batch_assets")
      .insert(rows.map(({ code_word_reward: _skip, ...row }) => row)));
  }
  if (assetsError && isMissingColumn(assetsError) && rows.some((row) => "code_word" in row)) {
    // Миграция 0013 ещё не применена: слово уже есть в утверждённых хуках, без колонки обойдёмся.
    console.error("reel_batch_assets.code_word missing, retrying without code words");
    ({ error: assetsError } = await supabase
      .from("reel_batch_assets")
      .insert(rows.map(({ code_word: _skip, ...row }) => row)));
  }
  if (assetsError && isMissingColumn(assetsError) && rows.some((row) => "hook_text" in row)) {
    // Миграция 0008 ещё не применена: собираем без утверждённых хуков, воркер возьмёт заготовки.
    console.error("reel_batch_assets.hook_text missing, retrying without hooks");
    ({ error: assetsError } = await supabase.from("reel_batch_assets").insert(
      rows.map(({ batch_id, object_path, file_name, file_size, content_type }) => ({
        batch_id,
        object_path,
        file_name,
        file_size,
        content_type,
      })),
    ));
  }
  if (assetsError) {
    console.error("create reel batch assets failed", assetsError);
    // Пустая сборка не должна съедать демо и блокировать буфер автопилота.
    const removed = await discardQueuedBatch(userId, batch.id);
    if (!removed) console.error("queued batch left without assets", batch.id);
    if (copies.length) await bucket.remove(copies);
    return { ok: false, error: "Видео загружены, но не удалось начать сборку. Попробуй ещё раз." };
  }
  if (args.remember !== false) {
    const { rememberBackings } = await import("./user-backings.server");
    await rememberBackings(supabase as never, userId, assets);
  }
  return { ok: true, id: batch.id };
}

export const createReelBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => inputSchema.parse(data))
  .handler(async ({ data, context }) => startReelBatchFor(context, data));

export type ReelBatchInput = z.output<typeof inputSchema>;
export const reelBatchInput = inputSchema;

/** Сборка из кабинета (и из MCP): те же проверки распаковки, демо и тарифа. */
export async function startReelBatchFor(
  context: { supabase: BatchDb; userId: string },
  data: ReelBatchInput,
) {
    // Новая сборка из кабинета - только после полной распаковки (0050). Автопилот идёт в
    // queueRegularReelBatch напрямую и сюда не попадает: у него проверки нет.
    const { requireUnpack } = await import("./unpack.server");
    const blocked = await requireUnpack(context.userId, data.lang);
    if (blocked) return blocked;
    return queueRegularReelBatch({
      supabase: context.supabase,
      userId: context.userId,
      assets: data.assets,
      niche: data.niche,
      lang: data.lang,
      style: data.style,
    });
}

/** Колонки нет в базе (PostgREST PGRST204 / Postgres 42703). */
export function isMissingColumn(error: { code?: string | null; message?: string | null }): boolean {
  return (
    error.code === "PGRST204" ||
    error.code === "42703" ||
    /column .* does not exist|Could not find the .* column/i.test(error.message ?? "")
  );
}

/** RPC ещё нет в базе (PostgREST PGRST202 / Postgres 42883). */
export function isMissingRpc(error: { code?: string | null; message?: string | null }): boolean {
  return (
    error.code === "PGRST202" ||
    error.code === "42883" ||
    /function .* does not exist|Could not find the function/i.test(error.message ?? "")
  );
}

/** Таблицы ещё нет в базе (PostgREST PGRST205 / Postgres 42P01). */
export function isMissingRelation(error: {
  code?: string | null;
  message?: string | null;
}): boolean {
  return (
    error.code === "PGRST205" ||
    error.code === "42P01" ||
    /relation .* does not exist|Could not find the table/i.test(error.message ?? "")
  );
}
