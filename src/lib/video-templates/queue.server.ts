/**
 * Серверная очередь 1-клик видео-шаблонов:
 * - поддержка встроенных и динамических шаблонов (общих и личных из public.video_templates);
 * - два режима: video_montage и 2-шаговый photo_to_video_montage (оживление фото -> шаблонный монтаж);
 * - обязательное списание кредитов для ВСЕХ пользователей (включая is_admin) и автовозврат при ошибке на любом шаге;
 * - автоматическое сохранение готового ролика в «Мой контент» (public.generated_content).
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { GENERATED_BUCKET } from "@/lib/content-generation.server";
import { debitCredits, refundCredits } from "@/lib/credits.server";
import { routeAndCreateTask, getRoutedTask } from "@/lib/providers/generation-router.server";
import { authorizedWorker } from "@/lib/reach-worker.server";
import { VIDEO_TEMPLATE_RENDER_CREDITS, findCatalogTemplate } from "./catalog";
import { buildPhotoToVideoPrompt, type DynamicVideoTemplate, type TemplateMode } from "./dynamic";
import { STARTER_VIDEO_TEMPLATES, validateVideoTemplate } from "./schema";
import { findAccessibleDynamicTemplate } from "./templates.server";
import {
  findNicheShowcaseTemplate,
  normalizeAssemblyFormat,
  type NicheShowcaseTemplate,
  type TemplateAssemblyFormat,
} from "./niche-showcase";
import { splitScriptTextChannels } from "./timeline";
import { buildNicheSpec } from "./niche-spec";
import { advanceNicheRender, enqueueNicheRender, readNichePlan, signNicheAssembly } from "./niche-queue.server";

const SOURCE_BUCKET = "reel-source-videos";
const READY_BUCKET = "reel-ready-videos";
const TEMPLATE_GENERATED_MODEL = "video-template";
const AI_VIDEO_TIMEOUT_MS = 15 * 60 * 1000;

export type TemplateRenderStatus = "generating_video" | "queued" | "processing" | "ready" | "failed";

export type TemplateRenderRow = {
  id: string;
  user_id: string;
  template_id: string;
  template_name: string;
  template_json: Record<string, unknown>;
  status: TemplateRenderStatus;
  mode?: TemplateMode;
  stage?: string;
  source_video_path: string | null;
  source_photo_path?: string | null;
  ai_generation_id?: string | null;
  ai_provider?: string | null;
  ai_prompt?: string | null;
  generated_content_id?: string | null;
  voice_audio_path: string | null;
  music_audio_path: string | null;
  script_text: string;
  tts_text: string | null;
  caption_text: string;
  language: string;
  slot_values: Record<string, string>;
  output_path: string | null;
  duration_sec: number | null;
  credits_charged: number;
  credits_refunded: boolean;
  qa_json: Record<string, unknown> | null;
  error: string | null;
  attempts: number;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
};

function toBrowserUrl(signedUrl: string): string {
  const browserBase = import.meta.env["VITE_SUPABASE_URL"];
  if (!browserBase) return signedUrl;
  try {
    const url = new URL(signedUrl);
    const base = new URL(browserBase);
    url.protocol = base.protocol;
    url.host = base.host;
    return url.toString();
  } catch {
    return signedUrl;
  }
}

function sanitizeFileExt(fileName: string, kind: "video" | "audio" | "image"): string {
  const fallback = kind === "audio" ? "mp3" : kind === "image" ? "jpg" : "mp4";
  const m = String(fileName ?? "").toLowerCase().match(/.([a-z0-9]{2,5})$/);
  const ext = m?.[1] ?? fallback;
  const allowed =
    kind === "image"
      ? ["jpg", "jpeg", "png", "webp"]
      : kind === "audio"
        ? ["mp3", "wav", "m4a"]
        : ["mp4", "mov", "webm", "m4v"];
  return allowed.includes(ext) ? ext : fallback;
}

export async function createTemplateUploadUrl(
  userId: string,
  fileName: string,
  kind: "video" | "audio" | "image" = "video",
) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const ext = sanitizeFileExt(fileName, kind);
  const objectPath = `${userId}/video-templates/${randomUUID()}.${ext}`;
  const { data, error } = await supabaseAdmin.storage
    .from(SOURCE_BUCKET)
    .createSignedUploadUrl(objectPath, { upsert: true });
  if (error || !data) {
    throw new Error("Не удалось подготовить ссылку для загрузки файла");
  }
  return {
    objectPath,
    uploadUrl: toBrowserUrl(data.signedUrl),
    token: data.token,
  };
}

export const enqueueTemplateInput = z.object({
  template_id: z.string().min(2).max(80),
  assembly_format: z.enum(["avatar_voice", "object_scenes", "hybrid"]).optional(),
  avatar_id: z.string().max(120).optional().nullable(),
  voice_id: z.string().max(120).optional().nullable(),
  interior_transform: z.boolean().optional().default(false),
  floorplan_photo_path: z.string().min(3).max(400).optional().nullable(),
  source_video_path: z.string().min(3).max(400).optional().nullable(),
  source_photo_path: z.string().min(3).max(400).optional().nullable(),
  voice_audio_path: z.string().min(3).max(400).optional().nullable(),
  music_audio_path: z.string().min(3).max(400).optional().nullable(),
  script_text: z.string().max(4000).optional().default(""),
  tts_text: z.string().max(4000).optional(),
  caption_text: z.string().max(4000).optional(),
  language: z.enum(["ru", "en"]).default("ru"),
  slot_values: z.record(z.string(), z.string().max(300)).optional().default({}),
  template_json: z.unknown().optional(),
  voice_mode: z.enum(["tts", "original"]).optional(),
  extra_photo_paths: z.array(z.string().min(3).max(400)).max(6).optional(),
  object_description: z.string().max(3000).optional(),
  after_photo_path: z.string().min(3).max(400).optional().nullable(),
});

async function refundTemplateJobOnce(
  supabaseAdmin: any,
  db: any,
  jobId: string,
  userId: string,
  creditsCharged: number,
  reason: string,
): Promise<boolean> {
  if (!Number.isFinite(creditsCharged) || creditsCharged <= 0) return false;
  const { data: lockRow } = await db
    .from("video_template_renders")
    .update({ credits_refunded: true, updated_at: new Date().toISOString() })
    .eq("id", jobId)
    .eq("credits_refunded", false)
    .select("id")
    .maybeSingle();

  if (!lockRow) return false;
  const refRes = await refundCredits(supabaseAdmin, userId, creditsCharged, reason);
  return refRes.ok;
}

export async function enqueueTemplateRender(userId: string, rawInput: unknown) {
  const parsed = enqueueTemplateInput.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false as const,
      status: 400,
      error: "Проверь заполнение полей шаблона",
    };
  }
  const input = parsed.data;

  // 1. Ищем шаблон: встроенный -> динамический из public.video_templates -> витрина ниш -> переданный JSON
  let dynamicTpl: DynamicVideoTemplate | null = null;
  let nicheTpl: NicheShowcaseTemplate | undefined;
  let templateObj = STARTER_VIDEO_TEMPLATES.find((t) => t.template_id === input.template_id);
  const starterMeta = templateObj ? findCatalogTemplate(templateObj.template_id) : undefined;
  if (templateObj && starterMeta && !input.voice_audio_path && !input.music_audio_path) {
    const spec = templateObj;
    return enqueueNicheRender(
      userId,
      { id: spec.template_id, assemblyFormat: "avatar_voice", mode: "video_montage", credits: starterMeta.credits, title: starterMeta.title },
      input,
      toBrowserUrl,
      () => ({ ...spec, overlays: spec.overlays.filter((o) => o.type !== "sticker" || Boolean(o.text_slot)) }),
    );
  }
  if (!templateObj) {
    dynamicTpl = await findAccessibleDynamicTemplate(userId, input.template_id);
    if (dynamicTpl) {
      const val = validateVideoTemplate(dynamicTpl.spec_json);
      if (val.ok) templateObj = val.template;
    }
  }
  if (!templateObj) {
    nicheTpl = findNicheShowcaseTemplate(input.template_id);
    if (nicheTpl) {
      const n = nicheTpl;
      return enqueueNicheRender(userId, n, input, toBrowserUrl, () => buildNicheSpec(n));
    }
  }
  if (!templateObj && input.template_json) {
    const val = validateVideoTemplate(input.template_json);
    if (!val.ok) return { ok: false as const, status: 400, error: "Некорректная схема шаблона" };
    templateObj = val.template;
  }
  if (!templateObj) {
    return { ok: false as const, status: 404, error: "Шаблон не найден" };
  }

  if (
    dynamicTpl &&
    dynamicTpl.mode === "video_montage" &&
    normalizeAssemblyFormat(dynamicTpl.assembly_format, dynamicTpl.mode) === "avatar_voice" &&
    !input.voice_audio_path &&
    !input.music_audio_path
  ) {
    const spec = templateObj;
    return enqueueNicheRender(
      userId,
      {
        id: dynamicTpl.slug,
        assemblyFormat: "avatar_voice",
        mode: "video_montage",
        credits: dynamicTpl.credits_cost || VIDEO_TEMPLATE_RENDER_CREDITS,
        title: { ru: dynamicTpl.title_ru, en: dynamicTpl.title_en || dynamicTpl.title_ru },
      },
      input,
      toBrowserUrl,
      () => spec,
    );
  }
  const mode: TemplateMode = dynamicTpl?.mode ?? nicheTpl?.mode ?? "video_montage";
  const assemblyFormat: TemplateAssemblyFormat =
    input.assembly_format ??
    normalizeAssemblyFormat(dynamicTpl?.assembly_format ?? nicheTpl?.assemblyFormat, mode);
  const catalogMeta = findCatalogTemplate(templateObj.template_id);
  const creditsCost =
    dynamicTpl?.credits_cost ?? nicheTpl?.credits ?? catalogMeta?.credits ?? VIDEO_TEMPLATE_RENDER_CREDITS;
  const templateDisplayName =
    dynamicTpl?.title_ru ?? nicheTpl?.title.ru ?? catalogMeta?.title.ru ?? templateObj.name ?? templateObj.template_id;

  const hasValidVideo = Boolean(input.source_video_path && input.source_video_path.startsWith(`${userId}/`));
  const hasValidPhoto = Boolean(input.source_photo_path && input.source_photo_path.startsWith(`${userId}/`));
  const hasValidFloorplan = Boolean(
    input.floorplan_photo_path && input.floorplan_photo_path.startsWith(`${userId}/`),
  );
  const hasAvatar = Boolean(input.avatar_id && input.avatar_id.trim().length > 0);

  if (assemblyFormat === "avatar_voice") {
    if (!hasValidVideo && !hasAvatar) {
      return {
        ok: false as const,
        status: 400,
        error: "Выбери свой аватар или загрузи видео для этого шаблона",
      };
    }
  } else if (assemblyFormat === "object_scenes") {
    if (!hasValidPhoto) {
      return { ok: false as const, status: 400, error: "Загрузи фото объекта или продукта для этого шаблона" };
    }
  } else if (assemblyFormat === "hybrid") {
    if (!hasValidPhoto) {
      return { ok: false as const, status: 400, error: "Загрузи фото объекта или продукта для средней сцены" };
    }
    if (!hasValidVideo && !hasAvatar) {
      return {
        ok: false as const,
        status: 400,
        error: "Выбери аватар или загрузи видео для вступления и финала",
      };
    }
  }

  const rawScript = (input.script_text || input.slot_values?.["hook_text"] || templateDisplayName).trim();
  const channels = splitScriptTextChannels({
    scriptText: rawScript,
    ...(input.tts_text !== undefined ? { ttsText: input.tts_text } : {}),
    ...(input.caption_text !== undefined ? { captionText: input.caption_text } : {}),
  });
  // Канал озвучки шаблона: русские ударения. Субтитры (caption_text) всегда чистые.
  if (channels.ttsText && /[а-яёА-ЯЁ]/.test(channels.ttsText)) {
    const { applyRussianStress, stripStressMarks } = await import("../russian-stress");
    channels.ttsText = await applyRussianStress(stripStressMarks(channels.ttsText), { format: "unicode" });
  }
  if (mode === "video_montage" && !channels.captionText) {
    return { ok: false as const, status: 400, error: "Добавь текст ролика для субтитров" };
  }

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as unknown as {
    from: (table: string) => any;
    rpc: (fn: string, args?: Record<string, unknown>) => Promise<{ data: any; error: any }>;
  };

  // Обязательное списание кредитов для ВСЕХ пользователей, включая is_admin (без обхода)
  const debit = await debitCredits(
    supabaseAdmin,
    userId,
    creditsCost,
    `video_template_render:${templateObj.template_id}`,
  );
  if (!debit.ok) {
    if (debit.reason === "insufficient") {
      return {
        ok: false as const,
        status: 402,
        error: "insufficient_credits",
        requiredCredits: creditsCost,
      };
    }
    return { ok: false as const, status: 500, error: "Не удалось списать кредиты, попробуй ещё раз" };
  }

  // Ветка 2-шагового режима (object_scenes / hybrid / photo_to_video_montage): сначала оживляем фото сцены
  if ((assemblyFormat === "object_scenes" || assemblyFormat === "hybrid" || mode === "photo_to_video_montage") && hasValidPhoto) {
    try {
      const { data: photoSigned, error: photoErr } = await supabaseAdmin.storage
        .from(SOURCE_BUCKET)
        .createSignedUrl(input.source_photo_path!, 24 * 3600);
      if (photoErr || !photoSigned?.signedUrl) {
        throw new Error("Не удалось подготовить ссылку на фото");
      }

      const photoUrl = toBrowserUrl(photoSigned.signedUrl);
      const refUrls: string[] = [photoUrl];
      if (hasValidFloorplan) {
        const { data: fpSigned } = await supabaseAdmin.storage
          .from(SOURCE_BUCKET)
          .createSignedUrl(input.floorplan_photo_path!, 24 * 3600);
        if (fpSigned?.signedUrl) refUrls.push(toBrowserUrl(fpSigned.signedUrl));
      }
      const firstKf = dynamicTpl?.reference_keyframes_json?.[0];
      if (firstKf?.storage_path) {
        const { data: kfSigned } = await supabaseAdmin.storage
          .from(SOURCE_BUCKET)
          .createSignedUrl(firstKf.storage_path, 24 * 3600);
        if (kfSigned?.signedUrl) refUrls.push(toBrowserUrl(kfSigned.signedUrl));
      }

      const promptSource = dynamicTpl ?? {
        ai_prompt_template: nicheTpl?.aiPromptTemplate ?? "",
        visual_blueprint_json: {},
        title_en: nicheTpl?.title.en ?? templateDisplayName,
        title_ru: nicheTpl?.title.ru ?? templateDisplayName,
      };
      let aiPrompt = buildPhotoToVideoPrompt(promptSource, {
        scriptText: channels.captionText,
        slotValues: input.slot_values,
        language: input.language,
      });
      if (input.interior_transform) {
        aiPrompt = `${aiPrompt} Transform the unfinished raw concrete interior from the photo into a finished designer interior with warm natural light while preserving exact room geometry and window placement.`.slice(0, 4000);
      }

      const targetSec = Math.max(
        5,
        Math.min(10, Math.round(Number(dynamicTpl?.visual_blueprint_json?.duration_sec ?? 6))),
      );

      const routed = await routeAndCreateTask({
        model: "seedance-2-fast",
        prompt: aiPrompt,
        aspect: "9:16",
        params: {
          duration: targetSec,
          quality: "720p",
        },
        refs: refUrls.length > 1 ? { imageRefs: refUrls } : { firstFrame: [photoUrl] },
      });

      if (!routed.ok) {
        await refundCredits(
          supabaseAdmin,
          userId,
          creditsCost,
          `video_template_ai_start_failed:${templateObj.template_id}`,
        );
        return {
          ok: false as const,
          status: 502,
          error: "Не удалось запустить оживление фото, кредиты возвращены",
        };
      }

      const { data: row, error: insError } = await db
        .from("video_template_renders")
        .insert({
          user_id: userId,
          template_id: dynamicTpl?.slug ?? templateObj.template_id,
          template_name: templateDisplayName,
          template_json: templateObj,
          status: "generating_video",
          mode: "photo_to_video_montage",
          assembly_format: assemblyFormat,
          avatar_id: input.avatar_id ?? null,
          voice_id: input.voice_id ?? null,
          interior_transform: Boolean(input.interior_transform),
          floorplan_photo_path: hasValidFloorplan ? input.floorplan_photo_path : null,
          stage: "ai_video",
          source_video_path: hasValidVideo ? input.source_video_path : null,
          source_photo_path: input.source_photo_path,
          ai_generation_id: routed.taskId,
          ai_provider: routed.provider,
          ai_prompt: aiPrompt,
          voice_audio_path: input.voice_audio_path ?? null,
          music_audio_path: input.music_audio_path ?? null,
          script_text: rawScript,
          tts_text: channels.ttsText,
          caption_text: channels.captionText || templateDisplayName,
          language: input.language,
          slot_values: input.slot_values,
          credits_charged: creditsCost,
          credits_refunded: false,
        })
        .select("*")
        .single();

      if (insError || !row) {
        await refundCredits(
          supabaseAdmin,
          userId,
          creditsCost,
          `video_template_enqueue_rollback:${templateObj.template_id}`,
        );
        return { ok: false as const, status: 500, error: "Не удалось сохранить задачу сборки" };
      }

      return {
        ok: true as const,
        status: 200,
        job: row as TemplateRenderRow,
        creditsBalance: debit.balance,
      };
    } catch {
      await refundCredits(
        supabaseAdmin,
        userId,
        creditsCost,
        `video_template_ai_exception:${templateObj.template_id}`,
      );
      return {
        ok: false as const,
        status: 500,
        error: "Не удалось запустить оживление фото, кредиты возвращены",
      };
    }
  }

  // Ветка video_montage: сразу в очередь рендер-воркера
  const { data: row, error: insError } = await db
    .from("video_template_renders")
    .insert({
      user_id: userId,
      template_id: dynamicTpl?.slug ?? templateObj.template_id,
      template_name: templateDisplayName,
      template_json: templateObj,
      status: "queued",
      mode: "video_montage",
      assembly_format: assemblyFormat,
      avatar_id: input.avatar_id ?? null,
      voice_id: input.voice_id ?? null,
      interior_transform: false,
      floorplan_photo_path: null,
      stage: "montage",
      source_video_path: hasValidVideo ? input.source_video_path! : null,
      voice_audio_path: input.voice_audio_path ?? null,
      music_audio_path: input.music_audio_path ?? null,
      script_text: rawScript,
      tts_text: channels.ttsText,
      caption_text: channels.captionText,
      language: input.language,
      slot_values: input.slot_values,
      credits_charged: creditsCost,
      credits_refunded: false,
    })
    .select("*")
    .single();

  if (insError || !row) {
    await refundCredits(supabaseAdmin, userId, creditsCost, `video_template_enqueue_rollback:${templateObj.template_id}`);
    return { ok: false as const, status: 500, error: "Не удалось поставить ролик в очередь" };
  }

  return {
    ok: true as const,
    status: 200,
    job: row as TemplateRenderRow,
    creditsBalance: debit.balance,
  };
}

/**
 * Продвигает задачи в стадии generating_video (шаг 1 режима photo_to_video_montage):
 * как только AI-видео готово, перекладывает его в reel-source-videos и переводит задачу в queued (шаг 2: монтаж воркером).
 * При сбое на этом шаге автоматически и идемпотентно возвращает кредиты.
 */
async function advanceGeneratingTemplateRenders(supabaseAdmin: any, db: any, userId: string): Promise<void> {
  const { data: pending } = await db
    .from("video_template_renders")
    .select("id, user_id, template_id, template_json, ai_generation_id, ai_provider, credits_charged, credits_refunded, created_at")
    .eq("user_id", userId)
    .eq("status", "generating_video")
    .limit(5);

  const rows = (pending ?? []) as Array<{
    id: string;
    user_id: string;
    template_id: string;
    template_json?: Record<string, unknown>;
    ai_generation_id: string | null;
    ai_provider: string | null;
    credits_charged: number;
    credits_refunded: boolean;
    created_at: string;
  }>;

  for (const r of rows) {
    if (readNichePlan(r.template_json)) {
      try {
        const failure = await advanceNicheRender(db, r as any);
        if (failure) {
          await db
            .from("video_template_renders")
            .update({ status: "failed", error: failure, completed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
            .eq("id", r.id)
            .eq("status", "generating_video");
          await refundTemplateJobOnce(supabaseAdmin, db, r.id, r.user_id, Number(r.credits_charged), `video_template_ai_failed:${r.template_id}`);
        }
      } catch {
        // повтор на следующем опросе
      }
      continue;
    }
    const ageMs = Date.now() - Date.parse(r.created_at);
    if (!r.ai_generation_id || ageMs > AI_VIDEO_TIMEOUT_MS) {
      await db
        .from("video_template_renders")
        .update({
          status: "failed",
          error: "Истекло время ожидания генерации видео по фото",
          completed_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", r.id)
        .eq("status", "generating_video");
      await refundTemplateJobOnce(
        supabaseAdmin,
        db,
        r.id,
        r.user_id,
        Number(r.credits_charged),
        `video_template_ai_timeout:${r.template_id}`,
      );
      continue;
    }

    try {
      const state = await getRoutedTask(r.ai_generation_id, { _provider: r.ai_provider ?? undefined });
      if (state.state === "pending") continue;

      if (state.state === "fail") {
        await db
          .from("video_template_renders")
          .update({
            status: "failed",
            error: "Не удалось сгенерировать видео из фото",
            completed_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq("id", r.id)
          .eq("status", "generating_video");
        await refundTemplateJobOnce(
          supabaseAdmin,
          db,
          r.id,
          r.user_id,
          Number(r.credits_charged),
          `video_template_ai_failed:${r.template_id}`,
        );
        continue;
      }

      // state === "success": перекладываем видео в reel-source-videos и передаём в очередь рендер-воркера
      const firstUrl = state.urls[0];
      if (!firstUrl) throw new Error("empty ai video url");
      const videoRes = await fetch(firstUrl);
      if (!videoRes.ok) {
        throw new Error(`ai video download ${videoRes.status}`);
      }
      const videoBytes = new Uint8Array(await videoRes.arrayBuffer());
      const sourcePath = `${r.user_id}/video-templates/ai-${r.id}.mp4`;
      const { error: upErr } = await supabaseAdmin.storage
        .from(SOURCE_BUCKET)
        .upload(sourcePath, videoBytes, { contentType: "video/mp4", upsert: true });
      if (upErr) throw new Error("ai video upload failed");

      await db
        .from("video_template_renders")
        .update({
          source_video_path: sourcePath,
          status: "queued",
          stage: "montage",
          updated_at: new Date().toISOString(),
        })
        .eq("id", r.id)
        .eq("status", "generating_video");
    } catch {
      // При временной сетевой ошибке повторим на следующем опросе, пока не истёк таймаут
    }
  }
}

export async function listUserTemplateRenders(userId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as unknown as { from: (table: string) => any };

  await advanceGeneratingTemplateRenders(supabaseAdmin, db, userId);

  const { data, error } = await db
    .from("video_template_renders")
    .select(
      "id, template_id, template_name, status, mode, stage, script_text, duration_sec, credits_charged, credits_refunded, output_path, generated_content_id, error, created_at, completed_at",
    )
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(20);

  if (error) {
    throw new Error("Не удалось загрузить историю сборок");
  }

  const rows = (data ?? []) as Partial<TemplateRenderRow>[];
  const items = await Promise.all(
    rows.map(async (r) => {
      let downloadUrl: string | null = null;
      if (r.status === "ready" && r.output_path) {
        const bucket = r.output_path.includes("/video-template-ready/") ? GENERATED_BUCKET : READY_BUCKET;
        const { data: signed } = await supabaseAdmin.storage.from(bucket).createSignedUrl(r.output_path, 3600);
        if (signed?.signedUrl) downloadUrl = toBrowserUrl(signed.signedUrl);
      }
      return {
        id: r.id!,
        template_id: r.template_id!,
        template_name: r.template_name || r.template_id!,
        status: r.status!,
        mode: r.mode ?? "video_montage",
        stage: r.stage ?? "montage",
        script_text: r.script_text ?? "",
        duration_sec: r.duration_sec ?? null,
        credits_charged: r.credits_charged ?? VIDEO_TEMPLATE_RENDER_CREDITS,
        credits_refunded: Boolean(r.credits_refunded),
        generated_content_id: r.generated_content_id ?? null,
        error: r.error ?? null,
        download_url: downloadUrl,
        created_at: r.created_at!,
        completed_at: r.completed_at ?? null,
      };
    }),
  );

  return items;
}

export type TemplateWorkerAction = "template-claim" | "template-complete" | "template-fail";

const completeTemplateInput = z.object({
  job_id: z.string().uuid(),
  object_path: z.string().min(3).max(400).optional(),
  duration_sec: z.number().min(0).max(3600).optional(),
  qa: z.record(z.string(), z.unknown()).optional(),
});

const failTemplateInput = z.object({
  job_id: z.string().uuid(),
  error: z.string().max(2000).optional().default("Render failed"),
});

function noStoreJson(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function handleTemplateWorker(
  request: Request,
  action: TemplateWorkerAction,
  token = process.env["RENDER_WORKER_TOKEN"],
): Promise<Response> {
  if (request.method !== "POST") return noStoreJson({ error: "Method not allowed" }, 405);
  if (!authorizedWorker(request, token)) return noStoreJson({ error: "Unauthorized" }, 401);

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as unknown as {
    from: (table: string) => any;
    rpc: (fn: string, args?: Record<string, unknown>) => Promise<{ data: any; error: any }>;
  };

  if (action === "template-claim") {
    const { data, error } = await db.rpc("claim_video_template_render");
    if (error) return noStoreJson({ error: "Claim failed" }, 500);
    const row = (Array.isArray(data) ? data[0] : data) as TemplateRenderRow | null;
    if (!row) {
      // Сюжетные ролики отдаём только воркеру, который умеет их собирать.
      const caps = (await request.json().catch(() => null)) as { story?: unknown } | null;
      if (caps?.story === true) {
        const { claimStory } = await import("@/lib/story-video.server");
        const job = await claimStory(supabaseAdmin as never).catch(() => null);
        if (job) return noStoreJson({ job }, 200);
      }
      return noStoreJson({ job: null }, 200);
    }
    const nichePlan = readNichePlan(row.template_json);
    let avatarUrl: string | null = null;
    let assembly: unknown = undefined;
    if (nichePlan) {
      try {
        const signed = await signNicheAssembly(db, nichePlan, String((row as any).assembly_format ?? ""), toBrowserUrl);
        avatarUrl = signed.presenter;
        assembly = signed.assembly ?? undefined;
      } catch {
        await db
          .from("video_template_renders")
          .update({ status: "failed", error: "Не удалось открыть исходные файлы", completed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
          .eq("id", row.id);
        await refundTemplateJobOnce(supabaseAdmin, db, row.id, row.user_id, Number(row.credits_charged), `video_template_sign_failed:${row.template_id}`);
        return noStoreJson({ job: null }, 200);
      }
    } else {
      if (!row.source_video_path) {
        return noStoreJson({ error: "Missing source video path" }, 500);
      }
      const { data: avatarSigned, error: avatarErr } = await supabaseAdmin.storage
        .from(SOURCE_BUCKET)
        .createSignedUrl(row.source_video_path, 3600);
      if (avatarErr || !avatarSigned?.signedUrl) {
        return noStoreJson({ error: "Could not sign avatar source URL" }, 500);
      }
      avatarUrl = toBrowserUrl(avatarSigned.signedUrl);
    }

    let voiceUrl: string | null = null;
    if (row.voice_audio_path) {
      const { data: v } = await supabaseAdmin.storage.from(SOURCE_BUCKET).createSignedUrl(row.voice_audio_path, 3600);
      if (v?.signedUrl) voiceUrl = toBrowserUrl(v.signedUrl);
    }
    let musicUrl: string | null = null;
    if (row.music_audio_path) {
      const { data: m } = await supabaseAdmin.storage.from(SOURCE_BUCKET).createSignedUrl(row.music_audio_path, 3600);
      if (m?.signedUrl) musicUrl = toBrowserUrl(m.signedUrl);
    }

    // Загружаем готовый ролик сразу в GENERATED_BUCKET (generated-content), чтобы он мгновенно попадал в «Мой контент» без копирования через RAM web-контейнера
    const objectPath = `${row.user_id}/video-template-ready/${row.id}.mp4`;
    const { data: uploadSigned, error: uploadErr } = await supabaseAdmin.storage
      .from(GENERATED_BUCKET)
      .createSignedUploadUrl(objectPath, { upsert: true });
    if (uploadErr || !uploadSigned?.signedUrl) {
      return noStoreJson({ error: "Could not sign output upload URL" }, 500);
    }

    return noStoreJson({
      job: {
        id: row.id,
        user_id: row.user_id,
        template: nichePlan ? (({ x_assembly: _plan, ...rest }) => rest)(row.template_json) : row.template_json,
        avatar_url: avatarUrl,
        ...(nichePlan ? { assembly, overlay_engine: "ass" } : {}),
        voice_url: voiceUrl,
        music_url: musicUrl,
        script_text: row.caption_text || row.script_text,
        tts_text: row.tts_text ?? row.script_text,
        caption_text: row.caption_text || row.script_text,
        language: row.language || "ru",
        slot_values: row.slot_values ?? {},
        object_path: objectPath,
        upload_url: toBrowserUrl(uploadSigned.signedUrl),
      },
    });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return noStoreJson({ error: "Invalid JSON" }, 400);
  }

  if ((body as { mode?: unknown } | null)?.mode === "story-upload" && action === "template-complete") {
    const u = z.object({ job_id: z.string().uuid(), object_path: z.string().min(3).max(400) }).safeParse(body);
    if (!u.success) return noStoreJson({ error: "Invalid upload payload" }, 400);
    const { storyUploadUrl } = await import("@/lib/story-video.server");
    const url = await storyUploadUrl(supabaseAdmin as never, u.data.job_id, u.data.object_path);
    return url ? noStoreJson({ upload_url: url }) : noStoreJson({ error: "Job not processing" }, 409);
  }

  if ((body as { mode?: unknown } | null)?.mode === "template-upload" && action === "template-complete") {
    const u = z.object({ job_id: z.string().uuid(), object_path: z.string().min(3).max(400) }).safeParse(body);
    if (!u.success) return noStoreJson({ error: "Invalid upload payload" }, 400);
    const { data: job } = await db
      .from("video_template_renders")
      .select("user_id")
      .eq("id", u.data.job_id)
      .eq("status", "processing")
      .maybeSingle();
    if (!job || u.data.object_path !== `${job.user_id}/video-template-ready/${u.data.job_id}.mp4`) {
      return noStoreJson({ error: "Job not processing" }, 409);
    }
    const { data: up } = await supabaseAdmin.storage
      .from(GENERATED_BUCKET)
      .createSignedUploadUrl(u.data.object_path, { upsert: true });
    if (!up?.signedUrl) return noStoreJson({ error: "Could not sign output upload URL" }, 500);
    return noStoreJson({ upload_url: toBrowserUrl(up.signedUrl) });
  }

  if ((body as { mode?: unknown } | null)?.mode === "story") {
    const story = await import("@/lib/story-video.server");
    if (action === "template-complete") {
      const p = z.object({
        job_id: z.string().uuid(),
        object_path: z.string().min(3).max(400),
        duration_sec: z.number().min(0).max(600),
        qc: z.object({ ok: z.boolean(), checks: z.array(z.object({ id: z.string().max(40), ok: z.boolean() })).max(20) }).passthrough(),
        timeline: z.array(z.object({ id: z.string().max(20), duration: z.number().min(0).max(600) })).max(20).optional(),
      }).safeParse(body);
      if (!p.success) return noStoreJson({ error: "Invalid complete payload" }, 400);
      const ok = await story.completeStory(supabaseAdmin as never, p.data as never);
      return ok ? noStoreJson({ ok: true }) : noStoreJson({ error: "Job not processing" }, 409);
    }
    const f = failTemplateInput.safeParse(body);
    if (!f.success) return noStoreJson({ error: "Invalid fail payload" }, 400);
    console.error("[story-video] render failed", f.data.error.slice(0, 300));
    const ok = await story.failStory(supabaseAdmin as never, f.data.job_id, "processing", "Не получилось собрать ролик. Кредиты возвращены, попробуй ещё раз.");
    return ok ? noStoreJson({ ok: true }) : noStoreJson({ error: "Job not processing" }, 409);
  }

  if (action === "template-complete") {
    const parsed = completeTemplateInput.safeParse(body);
    if (!parsed.success) return noStoreJson({ error: "Invalid complete payload" }, 400);
    const { job_id, object_path, duration_sec, qa } = parsed.data;
    const nowIso = new Date().toISOString();

    const { data: updated, error } = await db
      .from("video_template_renders")
      .update({
        status: "ready",
        stage: "done",
        output_path: object_path ?? null,
        duration_sec: duration_sec ?? null,
        qa_json: qa ?? null,
        error: null,
        completed_at: nowIso,
        updated_at: nowIso,
      })
      .eq("id", job_id)
      .eq("status", "processing")
      .select("id, user_id, template_id, template_name, mode, output_path, generated_content_id")
      .maybeSingle();

    if (error) return noStoreJson({ error: "Complete update failed" }, 500);
    if (!updated) return noStoreJson({ error: "Job not processing" }, 409);

    // Автоматически сохраняем готовый ролик в «Мой контент» (public.generated_content)
    if (object_path && object_path.includes("/video-template-ready/") && !updated.generated_content_id) {
      try {
        const genId = randomUUID();
        const { data: gcRow } = await supabaseAdmin
          .from("generated_content")
          .insert({
            id: genId,
            user_id: updated.user_id,
            kind: "video",
            model: TEMPLATE_GENERATED_MODEL,
            prompt: String(updated.template_name || "Видео по шаблону").slice(0, 160),
            params: {
              template_id: updated.template_id,
              template_render_id: updated.id,
              template_mode: updated.mode ?? "video_montage",
              ...(duration_sec && duration_sec > 0 ? { duration: Math.round(duration_sec) } : {}),
            },
            status: "ready",
            file_path: object_path,
            aspect: "9:16",
            hidden: false,
            finished_at: nowIso,
          } as never)
          .select("id")
          .maybeSingle();

        if (gcRow?.id) {
          await db
            .from("video_template_renders")
            .update({ generated_content_id: gcRow.id, updated_at: new Date().toISOString() })
            .eq("id", job_id);
        }
      } catch {
        // Не ломаем завершение рендера, если вторичная вставка не удалась
      }
    }

    return noStoreJson({ ok: true });
  }

  // template-fail: переводим в failed и автоматически возвращаем кредиты пользователю
  const parsed = failTemplateInput.safeParse(body);
  if (!parsed.success) return noStoreJson({ error: "Invalid fail payload" }, 400);
  const { job_id, error: errText } = parsed.data;
  console.error("[video-template] render failed", job_id, (errText || "Render failed").slice(0, 300));
  const safeError = "Не получилось собрать ролик. Кредиты возвращены, попробуй ещё раз.";

  const { data: failedRow, error: failErr } = await db
    .from("video_template_renders")
    .update({
      status: "failed",
      error: safeError,
      completed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", job_id)
    .eq("status", "processing")
    .select("id, user_id, template_id, credits_charged, credits_refunded")
    .maybeSingle();

  if (failErr) return noStoreJson({ error: "Fail update failed" }, 500);
  if (!failedRow) return noStoreJson({ error: "Job not processing" }, 409);

  const refunded = await refundTemplateJobOnce(
    supabaseAdmin,
    db,
    job_id,
    failedRow.user_id,
    Number(failedRow.credits_charged),
    `video_template_render_failed:${failedRow.template_id}`,
  );

  return noStoreJson({ ok: true, refunded });
}
