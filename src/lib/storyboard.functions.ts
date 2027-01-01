/**
 * Серверные функции «Раскадровки» в чате OKI (1.632):
 *  - разбивка сценария на N сцен (1 кредит);
 *  - генерация и перегенерация кадров в Nano Banana 2 1K (5 кредитов за кадр);
 *  - сборка видео из отмеченных кадров как мультиреференсов по порядку;
 *  - все кадры и видео сохраняются в generated_content («Мой контент»), списание работает и для админов.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { contentModel, maxSlotItems, videoQualities } from "./content-models";
import {
  STORYBOARD_ASPECTS,
  STORYBOARD_DEFAULT_VIDEO_MODEL_ID,
  STORYBOARD_FRAME_COUNTS,
  STORYBOARD_FRAME_MODEL_ID,
  STORYBOARD_FRAME_SIZE,
  STORYBOARD_SPLIT_COST,
  buildStoryboardFramePrompt,
  buildStoryboardVideoPayload,
  normalizeStoryboardBreakdown,
  storyboardFrameUnitCost,
} from "./oki-storyboard";
import { sanitizeDashes } from "./hook-text";
import {
  directorBreakdownInstruction,
  directorVideoMotionLine,
  planDirectorComposition,
  type DirectorPlan,
} from "./director-composition";

export type StoryboardFrameDTO = {
  id: string;
  idx: number;
  sceneText: string;
  prompt: string;
  status: "draft" | "processing" | "ready" | "failed";
  selected: boolean;
  version: number;
  contentId: string | null;
  imageUrl: string | null;
  error: string | null;
};

export type StoryboardVideoDTO = {
  contentId: string;
  status: "processing" | "ready" | "failed";
  videoUrl: string | null;
  error: string | null;
};

export type StoryboardDTO = {
  id: string;
  chatId: string | null;
  messageId: string | null;
  title: string;
  script: string;
  framesCount: number;
  aspect: string;
  style: string;
  characterDesc: string;
  characterRef: string | null;
  status: string;
  videoModel: string;
  videoDuration: number;
  videoQuality: string;
  frames: StoryboardFrameDTO[];
  video: StoryboardVideoDTO | null;
};

type SbRow = {
  id: string;
  user_id: string;
  chat_id: string | null;
  message_id: string | null;
  title: string;
  script: string;
  frames_count: number;
  aspect: string;
  style: string;
  character_desc: string;
  character_ref: string | null;
  status: string;
  video_model: string;
  video_duration: number;
  video_quality: string;
  video_content_id: string | null;
};

type FrameRow = {
  id: string;
  storyboard_id: string;
  user_id: string;
  idx: number;
  scene_text: string;
  prompt: string;
  content_id: string | null;
  status: string;
  selected: boolean;
  version: number;
};

type GenRow = {
  id: string;
  user_id: string;
  kind: "image" | "video" | "avatar";
  status: string;
  file_path: string | null;
  task_id: string | null;
  created_at: string;
  error: string | null;
};

const BREAKDOWN_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "characterDesc", "scenes"],
  properties: {
    title: { type: "string" },
    characterDesc: { type: "string" },
    scenes: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["sceneText", "prompt"],
        properties: {
          sceneText: { type: "string" },
          prompt: { type: "string" },
        },
      },
    },
  },
} as const;

async function hydrateStoryboard(sb: SbRow, refreshProcessing: boolean): Promise<StoryboardDTO> {
  const [{ supabaseAdmin }, gen] = await Promise.all([
    import("@/integrations/supabase/client.server"),
    import("./content-generation.server"),
  ]);

  const { data: frameData } = await supabaseAdmin
    .from("storyboard_frames" as never)
    .select(
      "id, storyboard_id, user_id, idx, scene_text, prompt, content_id, status, selected, version",
    )
    .eq("storyboard_id", sb.id)
    .order("idx", { ascending: true });

  const frameRows = (frameData ?? []) as unknown as FrameRow[];
  const contentIds = Array.from(
    new Set(
      [...frameRows.map((f) => f.content_id), sb.video_content_id].filter((id): id is string =>
        Boolean(id),
      ),
    ),
  );

  const loadGenRows = async (): Promise<Map<string, GenRow>> => {
    const map = new Map<string, GenRow>();
    if (!contentIds.length) return map;
    const { data } = await supabaseAdmin
      .from("generated_content")
      .select("id, user_id, kind, status, file_path, task_id, created_at, error")
      .in("id", contentIds);
    for (const r of (data ?? []) as unknown as GenRow[]) map.set(r.id, r);
    return map;
  };

  let genMap = await loadGenRows();

  if (refreshProcessing) {
    const pending = Array.from(genMap.values()).filter(
      (g) => g.status === "processing" && typeof g.task_id === "string" && g.task_id.length > 0,
    );
    if (pending.length) {
      let changed = false;
      for (let i = 0; i < pending.length; i += 6) {
        const batch = pending.slice(i, i + 6);
        const results = await Promise.all(
          batch.map((r) =>
            gen
              .refreshGeneration({
                id: r.id,
                user_id: r.user_id,
                kind: r.kind,
                task_id: r.task_id!,
                status: r.status,
                created_at: r.created_at,
              })
              .catch(() => false),
          ),
        );
        if (results.some(Boolean)) changed = true;
      }
      if (changed) {
        genMap = await loadGenRows();
      }
    }
  }

  const readyPaths = Array.from(genMap.values())
    .filter((g) => g.status === "ready" && g.file_path)
    .map((g) => g.file_path!);
  const signedMap = await gen.signGenerated(readyPaths);

  const frames: StoryboardFrameDTO[] = [];
  const statusUpdates: Array<{ id: string; status: string }> = [];

  for (const f of frameRows) {
    const g = f.content_id ? genMap.get(f.content_id) : undefined;
    let status: StoryboardFrameDTO["status"] =
      f.status === "ready" || f.status === "processing" || f.status === "failed"
        ? f.status
        : "draft";
    if (g) {
      if (g.status === "ready") status = "ready";
      else if (g.status === "failed") status = "failed";
      else if (g.status === "processing" || g.status === "queued") status = "processing";
    }
    if (status !== f.status) {
      statusUpdates.push({ id: f.id, status });
    }
    frames.push({
      id: f.id,
      idx: f.idx,
      sceneText: f.scene_text,
      prompt: f.prompt,
      status,
      selected: f.selected,
      version: f.version,
      contentId: f.content_id,
      imageUrl: g?.file_path ? (signedMap.get(g.file_path) ?? null) : null,
      error: g?.error ?? null,
    });
  }

  if (statusUpdates.length) {
    await Promise.all(
      statusUpdates.map((u) =>
        supabaseAdmin
          .from("storyboard_frames" as never)
          .update({ status: u.status, updated_at: new Date().toISOString() } as never)
          .eq("id", u.id),
      ),
    );
  }

  let video: StoryboardVideoDTO | null = null;
  if (sb.video_content_id) {
    const vg = genMap.get(sb.video_content_id);
    if (vg) {
      const vStatus: StoryboardVideoDTO["status"] =
        vg.status === "ready" ? "ready" : vg.status === "failed" ? "failed" : "processing";
      video = {
        contentId: vg.id,
        status: vStatus,
        videoUrl: vg.file_path ? (signedMap.get(vg.file_path) ?? null) : null,
        error: vg.error ?? null,
      };
    }
  }

  let nextSbStatus = sb.status;
  if (video?.status === "ready") nextSbStatus = "video_ready";
  else if (video?.status === "processing") nextSbStatus = "generating_video";
  else if (frames.some((f) => f.status === "processing")) nextSbStatus = "generating_frames";
  else if (frames.some((f) => f.status === "ready")) nextSbStatus = "ready";

  if (nextSbStatus !== sb.status) {
    await supabaseAdmin
      .from("storyboards" as never)
      .update({ status: nextSbStatus, updated_at: new Date().toISOString() } as never)
      .eq("id", sb.id);
  }

  return {
    id: sb.id,
    chatId: sb.chat_id,
    messageId: sb.message_id,
    title: sb.title,
    script: sb.script,
    framesCount: sb.frames_count,
    aspect: sb.aspect,
    style: sb.style,
    characterDesc: sb.character_desc,
    characterRef: sb.character_ref,
    status: nextSbStatus,
    videoModel: sb.video_model,
    videoDuration: sb.video_duration,
    videoQuality: sb.video_quality,
    frames,
    video,
  };
}

export const getStoryboardForMessage = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        storyboardId: z.string().uuid().optional(),
        chatId: z.string().max(120).nullable().optional(),
        messageId: z.string().max(120).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let query = supabaseAdmin
      .from("storyboards" as never)
      .select("*")
      .eq("user_id", context.userId);

    if (data.storyboardId) {
      query = query.eq("id", data.storyboardId);
    } else if (data.messageId) {
      query = query.eq("message_id", data.messageId);
      if (data.chatId) query = query.eq("chat_id", data.chatId);
    } else {
      return { ok: true as const, storyboard: null };
    }

    const { data: rows } = await query.order("created_at", { ascending: false }).limit(1);
    const sb = ((rows ?? []) as unknown as SbRow[])[0];
    if (!sb) return { ok: true as const, storyboard: null };

    const dto = await hydrateStoryboard(sb, true);
    return { ok: true as const, storyboard: dto };
  });

export const createStoryboardAndGenerateFrames = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        chatId: z.string().max(120).nullable().optional(),
        messageId: z.string().max(120).nullable().optional(),
        script: z.string().trim().min(10).max(8000),
        framesCount: z
          .number()
          .int()
          .refine((n) => (STORYBOARD_FRAME_COUNTS as readonly number[]).includes(n)),
        aspect: z.enum(STORYBOARD_ASPECTS),
        style: z.string().max(40).default("cinematic"),
        characterRef: z.string().max(500).nullable().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const [
      { supabaseAdmin },
      gen,
      { debitCredits, ensureUserCredits, refundCredits },
      { callAiModelText, stripJsonFence },
      { buildKieTask },
    ] = await Promise.all([
      import("@/integrations/supabase/client.server"),
      import("./content-generation.server"),
      import("./credits.server"),
      import("./ai-model-call.server"),
      import("./kie-client.server"),
    ]);

    const block = await gen.checkGenerationAccess(context.userId);
    if (block) return { ok: false as const, error: block };

    const unitCost = storyboardFrameUnitCost();
    const framesCost = data.framesCount * unitCost;
    const totalCost = STORYBOARD_SPLIT_COST + framesCost;

    // 1. Проверяем, хватит ли баланса на разбивку + все кадры до начала работы.
    const summaryBefore = await ensureUserCredits(supabaseAdmin as never, context.userId).catch(
      () => null,
    );
    if (summaryBefore && summaryBefore.balance < totalCost) {
      return {
        ok: false as const,
        error: "no_credits" as const,
        cost: totalCost,
        balance: summaryBefore.balance,
      };
    }

    // 2. Списываем 1 кредит за разбивку сценария (включая админов).
    const splitDebit = await debitCredits(
      supabaseAdmin as never,
      context.userId,
      STORYBOARD_SPLIT_COST,
      "storyboard:split",
    );
    if (!splitDebit.ok) {
      const s = await ensureUserCredits(supabaseAdmin as never, context.userId).catch(() => null);
      return {
        ok: false as const,
        error: splitDebit.reason === "insufficient" ? ("no_credits" as const) : ("save" as const),
        cost: totalCost,
        balance: s?.balance ?? 0,
      };
    }

    let currentBalance = splitDebit.balance;

    // 3. Делим сценарий на N сцен с помощью ИИ.
    let parsedBreakdown;
    // Режиссёрский слой: только при включённом флаге, иначе план пустой и промпт прежний.
    const directorPlan = await loadStoryboardDirectorPlan(context.userId, data.script, data.framesCount);
    try {
      const instructions = [
        `Ты режиссёр раскадровки. Разбей сценарий ровно на ${data.framesCount} последовательных кадров.`,
        "Для каждого кадра верни:",
        "- sceneText: короткое описание сцены на русском (1 предложение, обращение не требуется, только короткое тире «-»).",
        "- prompt: детальный промт для генерации изображения на английском (композиция, план, действие, окружение, свет, эмоции; без текста и субтитров на картинке).",
        "- characterDesc: короткое единое описание главного героя, одежды и атмосферы на английском, чтобы персонаж оставался одинаковым на всех кадрах.",
        "- title: короткое название истории на русском (до 6 слов).",
        "Ответ - строго JSON по схеме.",
      ].join("\n") + directorBreakdownInstruction(directorPlan);

      const aiText = await callAiModelText({
        call: { surface: "responses", model: "openai/gpt-5.4-mini" },
        instructions,
        input: `Формат: ${data.aspect}. Стиль: ${data.style}.\n\nСценарий:\n${data.script}`,
        json: {
          name: "storyboard_breakdown",
          schema: BREAKDOWN_SCHEMA as unknown as Record<string, unknown>,
        },
        maxOutputTokens: Math.min(8000, 1200 + data.framesCount * 160),
        userId: context.userId,
        kind: "storyboard-breakdown",
      });
      parsedBreakdown = normalizeStoryboardBreakdown(
        JSON.parse(stripJsonFence(aiText)),
        data.framesCount,
        data.script,
      );
    } catch (e) {
      console.error("storyboard split ai failed", e instanceof Error ? e.message : "unknown");
      const ref = await refundCredits(
        supabaseAdmin as never,
        context.userId,
        STORYBOARD_SPLIT_COST,
        "storyboard:split_refund",
      ).catch(() => null);
      if (ref?.ok) currentBalance = ref.balance;
      return { ok: false as const, error: "split_failed" as const, creditsBalance: currentBalance };
    }

    // 4. Сохраняем storyboards и storyboard_frames.
    const { data: sbInserted, error: sbErr } = await supabaseAdmin
      .from("storyboards" as never)
      .insert({
        user_id: context.userId,
        chat_id: data.chatId ?? null,
        message_id: data.messageId ?? null,
        title: parsedBreakdown.title,
        script: sanitizeDashes(data.script),
        frames_count: data.framesCount,
        aspect: data.aspect,
        style: data.style,
        character_desc: parsedBreakdown.characterDesc,
        character_ref: data.characterRef ?? null,
        status: "generating_frames",
        video_model: STORYBOARD_DEFAULT_VIDEO_MODEL_ID,
        video_duration: 12,
        video_quality: "720p",
      } as never)
      .select("*")
      .single();

    if (sbErr || !sbInserted) {
      const ref = await refundCredits(
        supabaseAdmin as never,
        context.userId,
        STORYBOARD_SPLIT_COST,
        "storyboard:save_refund",
      ).catch(() => null);
      if (ref?.ok) currentBalance = ref.balance;
      return { ok: false as const, error: "save" as const, creditsBalance: currentBalance };
    }

    const sbRow = sbInserted as unknown as SbRow;
    const frameInserts = parsedBreakdown.scenes.map((s) => ({
      storyboard_id: sbRow.id,
      user_id: context.userId,
      idx: s.idx,
      scene_text: s.sceneText,
      prompt: s.prompt,
      status: "draft",
      selected: true,
      version: 1,
    }));

    const { data: insertedFrames, error: frErr } = await supabaseAdmin
      .from("storyboard_frames" as never)
      .insert(frameInserts as never)
      .select(
        "id, storyboard_id, user_id, idx, scene_text, prompt, content_id, status, selected, version",
      )
      .order("idx", { ascending: true });

    if (frErr || !insertedFrames) {
      return { ok: false as const, error: "save" as const, creditsBalance: currentBalance };
    }

    const frameRows = insertedFrames as unknown as FrameRow[];

    // 5. Списываем кредиты за генерацию всех N кадров.
    const framesDebit = await debitCredits(
      supabaseAdmin as never,
      context.userId,
      framesCost,
      `storyboard:frames:${data.framesCount}`,
    );
    if (!framesDebit.ok) {
      const dto = await hydrateStoryboard(sbRow, false);
      return {
        ok: false as const,
        error: framesDebit.reason === "insufficient" ? ("no_credits" as const) : ("save" as const),
        cost: framesCost,
        balance: currentBalance,
        creditsBalance: currentBalance,
        storyboard: dto,
      };
    }
    currentBalance = framesDebit.balance;

    const heroUrl = data.characterRef
      ? await gen.resolveRefUrl(data.characterRef, context.userId)
      : null;
    const frameModel = contentModel(STORYBOARD_FRAME_MODEL_ID);
    let failedStarts = 0;

    // 6. Запускаем генерацию кадров батчами по 4, каждый сохраняется в generated_content («Мой контент»).
    for (let i = 0; i < frameRows.length; i += 4) {
      const batch = frameRows.slice(i, i + 4);
      await Promise.all(
        batch.map(async (f) => {
          const fullPrompt = buildStoryboardFramePrompt({
            scenePrompt: f.prompt,
            characterDesc: sbRow.character_desc,
            styleId: sbRow.style,
            hasCharacterRef: Boolean(heroUrl),
          });
          const built = buildKieTask({
            model: frameModel.id,
            prompt: fullPrompt,
            aspect: sbRow.aspect,
            params: { size: STORYBOARD_FRAME_SIZE },
            refs: heroUrl ? { refs: [heroUrl] } : {},
          });
          if (!built.ok) {
            failedStarts += 1;
            await supabaseAdmin
              .from("storyboard_frames" as never)
              .update({ status: "failed", updated_at: new Date().toISOString() } as never)
              .eq("id", f.id);
            return;
          }
          const task = await gen.createKieTask(built.body);
          if (!task.ok) {
            failedStarts += 1;
            await supabaseAdmin
              .from("storyboard_frames" as never)
              .update({ status: "failed", updated_at: new Date().toISOString() } as never)
              .eq("id", f.id);
            return;
          }
          const { data: genRow, error: genErr } = await supabaseAdmin
            .from("generated_content")
            .insert({
              user_id: context.userId,
              kind: "image",
              model: frameModel.id,
              prompt: fullPrompt,
              params: {
                size: STORYBOARD_FRAME_SIZE,
                _credits_charged: unitCost,
                _credits_refunded: false,
                storyboard_id: sbRow.id,
                storyboard_frame_idx: f.idx,
                ...directorFrameParam(directorPlan, f.idx),
              },
              status: "processing",
              aspect: sbRow.aspect,
              task_id: task.taskId,
            } as never)
            .select("id, user_id, kind, status, created_at")
            .single();

          if (genErr || !genRow) {
            failedStarts += 1;
            await supabaseAdmin
              .from("storyboard_frames" as never)
              .update({ status: "failed", updated_at: new Date().toISOString() } as never)
              .eq("id", f.id);
            return;
          }

          const g = genRow as unknown as {
            id: string;
            user_id: string;
            kind: "image";
            status: string;
            created_at: string;
          };
          await supabaseAdmin
            .from("storyboard_frames" as never)
            .update({
              content_id: g.id,
              status: "processing",
              updated_at: new Date().toISOString(),
            } as never)
            .eq("id", f.id);

          gen.pollInBackground({
            id: g.id,
            user_id: g.user_id,
            kind: "image",
            task_id: task.taskId,
            status: "processing",
            created_at: g.created_at,
          });
        }),
      );
    }

    if (failedStarts > 0) {
      const ref = await refundCredits(
        supabaseAdmin as never,
        context.userId,
        failedStarts * unitCost,
        `storyboard:frames_start_refund:${failedStarts}`,
      ).catch(() => null);
      if (ref?.ok) currentBalance = ref.balance;
    }

    const dto = await hydrateStoryboard(sbRow, false);
    return {
      ok: true as const,
      storyboard: dto,
      creditsBalance: currentBalance,
      creditsCharged: totalCost - failedStarts * unitCost,
    };
  });

export const updateStoryboardFrame = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        storyboardId: z.string().uuid(),
        frameId: z.string().uuid(),
        prompt: z.string().trim().min(1).max(2000).optional(),
        selected: z.boolean().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof data.prompt === "string") patch["prompt"] = sanitizeDashes(data.prompt);
    if (typeof data.selected === "boolean") patch["selected"] = data.selected;

    const { error } = await supabaseAdmin
      .from("storyboard_frames" as never)
      .update(patch as never)
      .eq("id", data.frameId)
      .eq("storyboard_id", data.storyboardId)
      .eq("user_id", context.userId);

    if (error) return { ok: false as const, error: "save" as const };
    return { ok: true as const };
  });

export const toggleAllStoryboardFrames = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        storyboardId: z.string().uuid(),
        selected: z.boolean(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("storyboard_frames" as never)
      .update({ selected: data.selected, updated_at: new Date().toISOString() } as never)
      .eq("storyboard_id", data.storyboardId)
      .eq("user_id", context.userId);

    if (error) return { ok: false as const, error: "save" as const };
    return { ok: true as const };
  });

export const regenerateStoryboardFrame = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        storyboardId: z.string().uuid(),
        frameId: z.string().uuid(),
        prompt: z.string().trim().min(1).max(2000),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const [
      { supabaseAdmin },
      gen,
      { debitCredits, ensureUserCredits, refundCredits },
      { buildKieTask },
    ] = await Promise.all([
      import("@/integrations/supabase/client.server"),
      import("./content-generation.server"),
      import("./credits.server"),
      import("./kie-client.server"),
    ]);

    const block = await gen.checkGenerationAccess(context.userId);
    if (block) return { ok: false as const, error: block };

    const [{ data: sbData }, { data: frData }] = await Promise.all([
      supabaseAdmin
        .from("storyboards" as never)
        .select("*")
        .eq("id", data.storyboardId)
        .eq("user_id", context.userId)
        .single(),
      supabaseAdmin
        .from("storyboard_frames" as never)
        .select("*")
        .eq("id", data.frameId)
        .eq("storyboard_id", data.storyboardId)
        .eq("user_id", context.userId)
        .single(),
    ]);

    if (!sbData || !frData) return { ok: false as const, error: "not_found" as const };
    const sb = sbData as unknown as SbRow;
    const frame = frData as unknown as FrameRow;

    const unitCost = storyboardFrameUnitCost();
    const debit = await debitCredits(
      supabaseAdmin as never,
      context.userId,
      unitCost,
      "storyboard:regen",
    );
    if (!debit.ok) {
      const s = await ensureUserCredits(supabaseAdmin as never, context.userId).catch(() => null);
      return {
        ok: false as const,
        error: debit.reason === "insufficient" ? ("no_credits" as const) : ("save" as const),
        cost: unitCost,
        balance: s?.balance ?? 0,
      };
    }

    let currentBalance = debit.balance;
    const cleanPrompt = sanitizeDashes(data.prompt);
    const heroUrl = sb.character_ref
      ? await gen.resolveRefUrl(sb.character_ref, context.userId)
      : null;
    const fullPrompt = buildStoryboardFramePrompt({
      scenePrompt: cleanPrompt,
      characterDesc: sb.character_desc,
      styleId: sb.style,
      hasCharacterRef: Boolean(heroUrl),
    });

    const frameModel = contentModel(STORYBOARD_FRAME_MODEL_ID);
    const built = buildKieTask({
      model: frameModel.id,
      prompt: fullPrompt,
      aspect: sb.aspect,
      params: { size: STORYBOARD_FRAME_SIZE },
      refs: heroUrl ? { refs: [heroUrl] } : {},
    });
    if (!built.ok) {
      const ref = await refundCredits(
        supabaseAdmin as never,
        context.userId,
        unitCost,
        "storyboard:regen_refund",
      ).catch(() => null);
      if (ref?.ok) currentBalance = ref.balance;
      return { ok: false as const, error: "unavailable" as const, creditsBalance: currentBalance };
    }

    const task = await gen.createKieTask(built.body);
    if (!task.ok) {
      const ref = await refundCredits(
        supabaseAdmin as never,
        context.userId,
        unitCost,
        "storyboard:regen_refund",
      ).catch(() => null);
      if (ref?.ok) currentBalance = ref.balance;
      return { ok: false as const, error: "unavailable" as const, creditsBalance: currentBalance };
    }

    const { data: genRow, error: genErr } = await supabaseAdmin
      .from("generated_content")
      .insert({
        user_id: context.userId,
        kind: "image",
        model: frameModel.id,
        prompt: fullPrompt,
        params: {
          size: STORYBOARD_FRAME_SIZE,
          _credits_charged: unitCost,
          _credits_refunded: false,
          storyboard_id: sb.id,
          storyboard_frame_idx: frame.idx,
        },
        status: "processing",
        aspect: sb.aspect,
        task_id: task.taskId,
      } as never)
      .select("id, user_id, kind, status, created_at")
      .single();

    if (genErr || !genRow) {
      const ref = await refundCredits(
        supabaseAdmin as never,
        context.userId,
        unitCost,
        "storyboard:regen_refund",
      ).catch(() => null);
      if (ref?.ok) currentBalance = ref.balance;
      return { ok: false as const, error: "save" as const, creditsBalance: currentBalance };
    }

    const g = genRow as unknown as {
      id: string;
      user_id: string;
      kind: "image";
      status: string;
      created_at: string;
    };
    const nextVersion = (frame.version ?? 1) + 1;
    await supabaseAdmin
      .from("storyboard_frames" as never)
      .update({
        prompt: cleanPrompt,
        content_id: g.id,
        status: "processing",
        version: nextVersion,
        updated_at: new Date().toISOString(),
      } as never)
      .eq("id", frame.id);

    gen.pollInBackground({
      id: g.id,
      user_id: g.user_id,
      kind: "image",
      task_id: task.taskId,
      status: "processing",
      created_at: g.created_at,
    });

    const dto = await hydrateStoryboard(sb, false);
    return {
      ok: true as const,
      storyboard: dto,
      creditsBalance: currentBalance,
      creditsCharged: unitCost,
    };
  });

export const generateStoryboardVideo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        storyboardId: z.string().uuid(),
        model: z.string().min(1).max(60).default(STORYBOARD_DEFAULT_VIDEO_MODEL_ID),
        duration: z.number().int().min(2).max(45),
        quality: z.string().max(10).default("720p"),
        customPrompt: z.string().max(2000).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const [
      { supabaseAdmin },
      gen,
      { debitCredits, ensureUserCredits, refundCredits },
      { buildKieTask },
      { runLiveContentGeneration },
    ] = await Promise.all([
      import("@/integrations/supabase/client.server"),
      import("./content-generation.server"),
      import("./credits.server"),
      import("./kie-client.server"),
      import("./content.functions"),
    ]);

    const block = await gen.checkGenerationAccess(context.userId);
    if (block) return { ok: false as const, error: block };

    const { data: sbData } = await supabaseAdmin
      .from("storyboards" as never)
      .select("*")
      .eq("id", data.storyboardId)
      .eq("user_id", context.userId)
      .single();

    if (!sbData) return { ok: false as const, error: "not_found" as const };
    const sb = sbData as unknown as SbRow;

    const hydrated = await hydrateStoryboard(sb, true);
    const selectedReady = hydrated.frames.filter(
      (f) => f.selected && f.status === "ready" && f.imageUrl,
    );
    if (!selectedReady.length) {
      return { ok: false as const, error: "no_frames" as const };
    }

    const videoModel = contentModel(data.model);
    const maxRefs = maxSlotItems(videoModel, "imageRefs");
    if (selectedReady.length > maxRefs) {
      return { ok: false as const, error: "too_many_frames" as const, maxFrames: maxRefs };
    }

    const payload = buildStoryboardVideoPayload({
      modelId: videoModel.id,
      duration: data.duration,
      quality: videoQualities(videoModel).includes(data.quality) ? data.quality : "720p",
      aspect: sb.aspect,
      styleId: sb.style,
      characterDesc: sb.character_desc,
      frames: selectedReady.map((f) => ({
        idx: f.idx,
        sceneText: f.sceneText,
        prompt: f.prompt,
        imageUrl: f.imageUrl!,
      })),
      customPrompt: data.customPrompt,
    });

    if (!payload.ok) {
      return { ok: false as const, error: payload.error, maxFrames: payload.maxFrames };
    }

    // Режиссёрский слой для видео: одно спокойное движение камеры, если пользователь не задал своё.
    const directorVideoPlan = data.customPrompt?.trim()
      ? null
      : await loadStoryboardDirectorPlan(context.userId, sb.script, selectedReady.length);
    const directorMotion = directorVideoPlan ? directorVideoMotionLine(directorVideoPlan) : "";
    const videoPromptText = directorMotion ? payload.prompt + "\n" + directorMotion : payload.prompt;

    const videoParams: Record<string, string | number | boolean | string[]> = {
      duration: payload.duration,
      quality: payload.quality,
      sound: true,
      storyboard_id: sb.id,
    };

    const { applyRussianStress } = await import("./russian-stress");
    const built = buildKieTask({
      model: videoModel.id,
      prompt: await applyRussianStress(videoPromptText, { format: "unicode" }),
      aspect: payload.aspect,
      params: videoParams,
      refs: { imageRefs: payload.imageUrls },
    });
    if (!built.ok) {
      return { ok: false as const, error: "unavailable" as const };
    }
    // Кадры в том же порядке сохраняем в записи - для «Сгенерировать заново» без повторной загрузки.
    videoParams["ref_imageRefs"] = payload.imageUrls;

    const result = await runLiveContentGeneration(
      {
        userId: context.userId,
        model: videoModel,
        prompt: videoPromptText,
        aspect: payload.aspect,
        params: videoParams,
        want: 1,
      },
      {
        debit: (uid, amount, reason) => debitCredits(supabaseAdmin as never, uid, amount, reason),
        refund: (uid, amount, reason) => refundCredits(supabaseAdmin as never, uid, amount, reason),
        createTask: () => gen.createKieTask(built.body),
        insertRow: async (rowPayload) => {
          const { data: row, error } = await supabaseAdmin
            .from("generated_content")
            .insert(rowPayload as never)
            .select(
              "id, kind, model, prompt, params, status, aspect, file_path, poster_path, error, created_at, hidden, source_template_id",
            )
            .single();
          return { data: (row as never) ?? null, error };
        },
        poll: (r) => gen.pollInBackground(r),
      },
    );

    if (!result.ok) {
      if (result.error === "insufficient_credits") {
        const s = await ensureUserCredits(supabaseAdmin as never, context.userId).catch(() => null);
        return {
          ok: false as const,
          error: "no_credits" as const,
          cost: payload.cost,
          balance: s?.balance ?? 0,
        };
      }
      return { ok: false as const, error: result.error, creditsBalance: result.creditsBalance };
    }

    await supabaseAdmin
      .from("storyboards" as never)
      .update({
        video_content_id: result.item.id,
        video_model: videoModel.id,
        video_duration: payload.duration,
        video_quality: payload.quality,
        status: "generating_video",
        updated_at: new Date().toISOString(),
      } as never)
      .eq("id", sb.id);

    const updatedSb = await hydrateStoryboard(
      {
        ...sb,
        video_content_id: result.item.id,
        video_model: videoModel.id,
        video_duration: payload.duration,
        video_quality: payload.quality,
        status: "generating_video",
      },
      false,
    );

    return {
      ok: true as const,
      storyboard: updatedSb,
      creditsBalance: result.creditsBalance,
      creditsCharged: payload.cost,
    };
  });

/** План режиссёрской композиции для раскадровки. Флаг выключен или сбой - план без применения. */
async function loadStoryboardDirectorPlan(userId: string, script: string, framesCount: number): Promise<DirectorPlan> {
  try {
    const { isDirectorCompositionEnabled, loadDirectorNicheText } = await import("./director-composition.server");
    const enabled = await isDirectorCompositionEnabled();
    if (!enabled) return planDirectorComposition({ enabled: false, script, framesCount });
    const nicheText = await loadDirectorNicheText(userId);
    return planDirectorComposition({ enabled: true, script, nicheText, framesCount });
  } catch {
    return planDirectorComposition({ enabled: false, script, framesCount });
  }
}

function directorFrameParam(plan: DirectorPlan, idx: number): Record<string, string> {
  const choice = plan.applied ? plan.frames.find((f) => f.idx === idx) : undefined;
  return choice ? { director_preset: choice.preset } : {};
}
