/**
 * Серверная очередь 1-клик видео-шаблонов: загрузка исходника, постановка в очередь,
 * обязательное списание кредитов (включая is_admin), возврат при ошибке и API воркера.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { debitCredits, refundCredits } from "@/lib/credits.server";
import { authorizedWorker } from "@/lib/reach-worker.server";
import { VIDEO_TEMPLATE_RENDER_CREDITS, findCatalogTemplate } from "./catalog";
import { STARTER_VIDEO_TEMPLATES, validateVideoTemplate } from "./schema";
import { splitScriptTextChannels } from "./timeline";

const SOURCE_BUCKET = "reel-source-videos";
const READY_BUCKET = "reel-ready-videos";

export type TemplateRenderRow = {
  id: string;
  user_id: string;
  template_id: string;
  template_name: string;
  template_json: Record<string, unknown>;
  status: "queued" | "processing" | "ready" | "failed";
  source_video_path: string;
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

function sanitizeFileExt(fileName: string, fallback = "mp4"): string {
  const m = String(fileName ?? "").toLowerCase().match(/\.([a-z0-9]{2,5})$/);
  const ext = m?.[1] ?? fallback;
  return ["mp4", "mov", "webm", "m4v", "mp3", "wav", "m4a"].includes(ext) ? ext : fallback;
}

export async function createTemplateUploadUrl(userId: string, fileName: string, kind: "video" | "audio" = "video") {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const ext = sanitizeFileExt(fileName, kind === "audio" ? "mp3" : "mp4");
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
  source_video_path: z.string().min(3).max(400),
  voice_audio_path: z.string().min(3).max(400).optional().nullable(),
  music_audio_path: z.string().min(3).max(400).optional().nullable(),
  script_text: z.string().min(1).max(4000),
  tts_text: z.string().max(4000).optional(),
  caption_text: z.string().max(4000).optional(),
  language: z.enum(["ru", "en"]).default("ru"),
  slot_values: z.record(z.string(), z.string().max(300)).optional().default({}),
  template_json: z.unknown().optional(),
});

export async function enqueueTemplateRender(userId: string, rawInput: unknown) {
  const parsed = enqueueTemplateInput.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false as const,
      status: 400,
      error: "Проверь заполнение полей: видео, шаблон и текст ролика обязательны",
    };
  }
  const input = parsed.data;
  if (!input.source_video_path.startsWith(`${userId}/`)) {
    return { ok: false as const, status: 403, error: "Недопустимый путь к исходному видео" };
  }

  // Находим шаблон в библиотеке или валидируем переданный JSON
  let templateObj = STARTER_VIDEO_TEMPLATES.find((t) => t.template_id === input.template_id);
  if (!templateObj && input.template_json) {
    const val = validateVideoTemplate(input.template_json);
    if (!val.ok) return { ok: false as const, status: 400, error: "Некорректный JSON-шаблон" };
    templateObj = val.template;
  }
  if (!templateObj) {
    return { ok: false as const, status: 404, error: "Шаблон не найден" };
  }

  const catalogMeta = findCatalogTemplate(templateObj.template_id);
  const creditsCost = catalogMeta?.credits ?? VIDEO_TEMPLATE_RENDER_CREDITS;
  const templateDisplayName = catalogMeta?.title.ru ?? templateObj.name ?? templateObj.template_id;
  const channels = splitScriptTextChannels({
    scriptText: input.script_text,
    ttsText: input.tts_text,
    captionText: input.caption_text,
  });
  // Канал озвучки шаблона: русские ударения для будущей/отдельной озвучки. Субтитры (caption_text) всегда чистые.
  if (channels.ttsText && /[а-яёА-ЯЁ]/.test(channels.ttsText)) {
    const { applyRussianStress, stripStressMarks } = await import("../russian-stress");
    channels.ttsText = await applyRussianStress(stripStressMarks(channels.ttsText), { format: "unicode" });
  }
  if (!channels.captionText) {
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

  const { data: row, error: insError } = await db
    .from("video_template_renders")
    .insert({
      user_id: userId,
      template_id: templateObj.template_id,
      template_name: templateDisplayName,
      template_json: templateObj,
      status: "queued",
      source_video_path: input.source_video_path,
      voice_audio_path: input.voice_audio_path ?? null,
      music_audio_path: input.music_audio_path ?? null,
      script_text: input.script_text.trim(),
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

export async function listUserTemplateRenders(userId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as unknown as { from: (table: string) => any };
  const { data, error } = await db
    .from("video_template_renders")
    .select("id, template_id, template_name, status, script_text, duration_sec, credits_charged, credits_refunded, output_path, error, created_at, completed_at")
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
        const { data: signed } = await supabaseAdmin.storage
          .from(READY_BUCKET)
          .createSignedUrl(r.output_path, 3600);
        if (signed?.signedUrl) downloadUrl = toBrowserUrl(signed.signedUrl);
      }
      return {
        id: r.id!,
        template_id: r.template_id!,
        template_name: r.template_name || r.template_id!,
        status: r.status!,
        script_text: r.script_text ?? "",
        duration_sec: r.duration_sec ?? null,
        credits_charged: r.credits_charged ?? VIDEO_TEMPLATE_RENDER_CREDITS,
        credits_refunded: Boolean(r.credits_refunded),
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
    if (!row) return noStoreJson({ job: null }, 200);

    const { data: avatarSigned, error: avatarErr } = await supabaseAdmin.storage
      .from(SOURCE_BUCKET)
      .createSignedUrl(row.source_video_path, 3600);
    if (avatarErr || !avatarSigned?.signedUrl) {
      return noStoreJson({ error: "Could not sign avatar source URL" }, 500);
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

    const objectPath = `${row.user_id}/video-templates/${row.id}.mp4`;
    const { data: uploadSigned, error: uploadErr } = await supabaseAdmin.storage
      .from(READY_BUCKET)
      .createSignedUploadUrl(objectPath, { upsert: true });
    if (uploadErr || !uploadSigned?.signedUrl) {
      return noStoreJson({ error: "Could not sign output upload URL" }, 500);
    }

    return noStoreJson({
      job: {
        id: row.id,
        user_id: row.user_id,
        template: row.template_json,
        avatar_url: toBrowserUrl(avatarSigned.signedUrl),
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

  if (action === "template-complete") {
    const parsed = completeTemplateInput.safeParse(body);
    if (!parsed.success) return noStoreJson({ error: "Invalid complete payload" }, 400);
    const { job_id, object_path, duration_sec, qa } = parsed.data;
    const { data: updated, error } = await db
      .from("video_template_renders")
      .update({
        status: "ready",
        output_path: object_path ?? null,
        duration_sec: duration_sec ?? null,
        qa_json: qa ?? null,
        error: null,
        completed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", job_id)
      .eq("status", "processing")
      .select("id")
      .maybeSingle();

    if (error) return noStoreJson({ error: "Complete update failed" }, 500);
    if (!updated) return noStoreJson({ error: "Job not processing" }, 409);
    return noStoreJson({ ok: true });
  }

  // template-fail: переводим в failed и автоматически возвращаем кредиты пользователю
  const parsed = failTemplateInput.safeParse(body);
  if (!parsed.success) return noStoreJson({ error: "Invalid fail payload" }, 400);
  const { job_id, error: errText } = parsed.data;
  const safeError = (errText || "Render failed").slice(0, 2000);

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

  let refunded = false;
  if (!failedRow.credits_refunded && Number(failedRow.credits_charged) > 0) {
    const { data: lockRow } = await db
      .from("video_template_renders")
      .update({ credits_refunded: true, updated_at: new Date().toISOString() })
      .eq("id", job_id)
      .eq("credits_refunded", false)
      .select("id")
      .maybeSingle();

    if (lockRow) {
      const refRes = await refundCredits(
        supabaseAdmin,
        failedRow.user_id,
        Number(failedRow.credits_charged),
        `video_template_render_failed:${failedRow.template_id}`,
      );
      refunded = refRes.ok;
    }
  }

  return noStoreJson({ ok: true, refunded });
}
