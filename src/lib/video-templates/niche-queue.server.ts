/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Сборка нишевых шаблонов витрины: озвучка, ведущий (своё видео или аватар),
 * фото объекта, планировка и превращение в готовый интерьер.
 */
import { randomUUID } from "node:crypto";
import { debitCredits, refundCredits } from "@/lib/credits.server";
import { getRoutedTask, routeAndCreateTask } from "@/lib/providers/generation-router.server";
import type { NicheShowcaseTemplate } from "./niche-showcase";
import { interiorPrompt, planAssembly, type AssemblyScene } from "./niche-spec";
import { cleanTemplateScript, fallbackScriptFromDescription, TEMPLATE_PHOTOS_MAX } from "./remix";
import { synthesizeTemplateVoice } from "./voice.server";

const SOURCE_BUCKET = "reel-source-videos";
const AVATAR_BUCKET = "chat-attachments";
const PENDING_TIMEOUT_MS = 15 * 60 * 1000;
const INTERIOR_MAX = 2;

type MediaRef = { bucket: string; path: string };
type PendingTask = {
  kind: "interior" | "avatar";
  index: number;
  taskId: string;
  provider: string | null;
};
export type NicheAssemblyPlan = {
  v: 1;
  photos: MediaRef[];
  after: (MediaRef | null)[];
  floorplan: MediaRef | null;
  presenter: MediaRef | null;
  pending: PendingTask[];
};

export type NicheInput = {
  avatar_id?: string | null | undefined;
  voice_id?: string | null | undefined;
  voice_mode?: "tts" | "original" | undefined;
  interior_transform?: boolean | undefined;
  floorplan_photo_path?: string | null | undefined;
  source_video_path?: string | null | undefined;
  source_photo_path?: string | null | undefined;
  extra_photo_paths?: string[] | undefined;
  after_photo_path?: string | null | undefined;
  object_description?: string | undefined;
  script_text: string;
  language: "ru" | "en";
  slot_values: Record<string, string>;
};

const own = (userId: string, p: string | null | undefined): p is string =>
  typeof p === "string" && p.startsWith(`${userId}/`) && !p.includes("..");

async function scriptFromDescription(
  desc: string,
  tpl: RemixTemplate,
  lang: "ru" | "en",
): Promise<string> {
  try {
    const { generateResponse } = await import("@/lib/ai-gateway.server");
    const res = await Promise.race([
      generateResponse({
        model: "openai/gpt-6-astra",
        instructions:
          lang === "en"
            ? `Write a 15-25 second voiceover for a vertical reel "${tpl.title.en}" based only on the facts in the description. Do not invent facts. Return only the spoken text.`
            : `Напиши текст озвучки на 15-25 секунд (40-60 слов) для вертикального ролика «${tpl.title.ru}» только по фактам из описания. Ничего не выдумывай. Обращение на «ты», только короткий дефис. Верни только текст для озвучки.`,
        input: desc,
        max_output_tokens: 300,
      }),
      new Promise<null>((r) => setTimeout(() => r(null), 25_000)),
    ]);
    const r = res as any;
    const out = cleanTemplateScript(r?.output_text ?? r?.output?.[0]?.content?.[0]?.text ?? "");
    if (out.length >= 60) return out;
  } catch {
    // запасной текст ниже
  }
  return fallbackScriptFromDescription(desc, lang, tpl.id.startsWith("re-"));
}

async function resolvePresenter(
  userId: string,
  input: NicheInput,
): Promise<{ ref: MediaRef | null; heygenId: string | null }> {
  if (own(userId, input.source_video_path))
    return { ref: { bucket: SOURCE_BUCKET, path: input.source_video_path }, heygenId: null };
  const id = (input.avatar_id ?? "").trim();
  if (!id) return { ref: null, heygenId: null };
  if (id.startsWith("ua:")) {
    const { getUserAvatar, resolveAvatarFileRef } = await import("@/lib/user-avatars.server");
    const av = await getUserAvatar(userId, id.slice(3));
    const file = av?.files.find((f) => f.kind === "video");
    if (!file) return { ref: null, heygenId: null };
    const r = await resolveAvatarFileRef(userId, file.id);
    return { ref: r ? { bucket: AVATAR_BUCKET, path: r.path } : null, heygenId: null };
  }
  return { ref: null, heygenId: id };
}

export type RemixTemplate = Pick<
  NicheShowcaseTemplate,
  "id" | "assemblyFormat" | "mode" | "credits" | "title" | "supportsInteriorTransform"
>;

export async function enqueueNicheRender(
  userId: string,
  tpl: RemixTemplate,
  input: NicheInput,
  toUrl: (u: string) => string,
  makeSpec: () => object,
) {
  const fail = (status: number, error: string) => ({ ok: false as const, status, error });
  const fmt = tpl.assemblyFormat;
  const lang = input.language;
  const needsPhotos = fmt !== "avatar_voice";
  const needsPresenter = fmt !== "object_scenes";

  const photoPaths = needsPhotos
    ? [
        ...new Set(
          [input.source_photo_path, ...(input.extra_photo_paths ?? [])].filter((p): p is string =>
            own(userId, p),
          ),
        ),
      ].slice(0, TEMPLATE_PHOTOS_MAX)
    : [];
  if (needsPhotos && !photoPaths.length) return fail(400, "Загрузи фото объекта для этого шаблона");

  const presenter = needsPresenter
    ? await resolvePresenter(userId, input)
    : { ref: null, heygenId: null };
  if (needsPresenter && !presenter.ref && !presenter.heygenId) {
    return fail(400, "Загрузи видео в кадре или выбери аватар с видео");
  }

  let heygenKey: string | null = null;
  if (presenter.heygenId) {
    const { loadModuleKey } = await import("@/lib/module-keys.server");
    heygenKey = await loadModuleKey(userId, "heygen");
    if (!heygenKey) return fail(400, "Аватар не подключён. Загрузи своё видео");
  }

  let script = cleanTemplateScript(input.script_text);
  const desc = (input.object_description ?? "").trim();
  if (!script && !desc) return fail(400, "Добавь описание объекта или текст ролика");

  // Без явного выбора своё загруженное видео сохраняет исходный звук.
  const keepOriginal =
    input.voice_mode === "original" ||
    (input.voice_mode === undefined && own(userId, input.source_video_path));
  const useTts = fmt === "object_scenes" || Boolean(presenter.heygenId) || !keepOriginal;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as any;
  const cost = tpl.credits;
  const debit = await debitCredits(supabaseAdmin, userId, cost, `video_template_render:${tpl.id}`);
  if (!debit.ok) {
    if (debit.reason === "insufficient")
      return {
        ok: false as const,
        status: 402,
        error: "insufficient_credits",
        requiredCredits: cost,
      };
    return fail(500, "Не удалось списать кредиты, попробуй ещё раз");
  }
  const rollback = async (status: number, error: string) => {
    await refundCredits(supabaseAdmin, userId, cost, `video_template_rollback:${tpl.id}`);
    return fail(status, error);
  };

  try {
    if (!script) script = await scriptFromDescription(desc, tpl, lang);
    const { stripStressMarks, applyRussianStress } = await import("@/lib/russian-stress");
    const caption = stripStressMarks(script);
    const jobKey = randomUUID();

    let voicePath: string | null = null;
    let voice: { bytes: Uint8Array; type: string } | null = null;
    if (useTts) {
      voice = await synthesizeTemplateVoice(caption, input.voice_id, lang);
      if (!voice) return rollback(502, "Не удалось озвучить текст, кредиты возвращены");
      const ext = voice.type.includes("wav") ? "wav" : "mp3";
      voicePath = `${userId}/video-templates/voice-${jobKey}.${ext}`;
      const up = await db.storage
        .from(SOURCE_BUCKET)
        .upload(voicePath, voice.bytes, { contentType: voice.type, upsert: true });
      if (up.error) return rollback(500, "Не удалось сохранить озвучку, кредиты возвращены");
    }

    const plan: NicheAssemblyPlan = {
      v: 1,
      photos: photoPaths.map((path) => ({ bucket: SOURCE_BUCKET, path })),
      after: photoPaths.map(() => null),
      floorplan:
        needsPhotos && own(userId, input.floorplan_photo_path)
          ? { bucket: SOURCE_BUCKET, path: input.floorplan_photo_path }
          : null,
      presenter: presenter.ref,
      pending: [],
    };

    if (needsPhotos && own(userId, input.after_photo_path))
      plan.after[0] = { bucket: SOURCE_BUCKET, path: input.after_photo_path };

    if (presenter.heygenId && heygenKey && voice) {
      const hg = await import("@/lib/heygen.server");
      const asset = await hg.uploadHeygenAsset(
        heygenKey,
        voice.bytes,
        voice.type,
        voice.type.includes("wav") ? "voice.wav" : "voice.mp3",
      );
      if (!asset.ok)
        return rollback(502, "Не удалось передать озвучку аватару, кредиты возвращены");
      const created = await hg.createHeygenVideo(
        heygenKey,
        {
          source: { kind: "avatar", avatarId: presenter.heygenId },
          script: caption,
          voice: { kind: "audio", assetId: asset.assetId },
          aspect: "9:16",
          resolution: "720p",
          captions: false,
          title: "xReels",
        },
        jobKey,
      );
      if (!created.ok) return rollback(502, "Не удалось запустить аватар, кредиты возвращены");
      plan.pending.push({ kind: "avatar", index: 0, taskId: created.videoId, provider: "heygen" });
    }

    const transform =
      needsPhotos && Boolean(input.interior_transform) && tpl.supportsInteriorTransform;
    if (transform) {
      const sign = async (r: MediaRef) => {
        const u = (await db.storage.from(r.bucket).createSignedUrl(r.path, 24 * 3600)).data
          ?.signedUrl as string | undefined;
        return u ? toUrl(u) : undefined;
      };
      const planUrl = plan.floorplan ? await sign(plan.floorplan) : undefined;
      for (let i = 0; i < Math.min(INTERIOR_MAX, plan.photos.length); i += 1) {
        const url = await sign(plan.photos[i]!);
        if (!url) return rollback(500, "Не удалось открыть фото, кредиты возвращены");
        const routed = await routeAndCreateTask({
          model: "nano-banana-2",
          prompt: interiorPrompt(input.slot_values["interior_style"], Boolean(planUrl)),
          aspect: "9:16",
          params: { size: "1K" },
          refs: { refs: planUrl ? [url, planUrl] : [url] },
        });
        if (!routed.ok)
          return rollback(502, "Не удалось создать готовый интерьер, кредиты возвращены");
        plan.pending.push({
          kind: "interior",
          index: i,
          taskId: routed.taskId,
          provider: routed.provider,
        });
      }
    }

    const spec = makeSpec();
    const pending = plan.pending.length > 0;
    const { data: row, error } = await db
      .from("video_template_renders")
      .insert({
        user_id: userId,
        template_id: tpl.id,
        template_name: tpl.title[lang],
        template_json: { ...spec, x_assembly: plan },
        status: pending ? "generating_video" : "queued",
        mode: tpl.mode,
        assembly_format: fmt,
        avatar_id: input.avatar_id ?? null,
        voice_id: input.voice_id ?? null,
        interior_transform: transform,
        floorplan_photo_path: plan.floorplan?.path ?? null,
        stage: pending ? "ai_video" : "montage",
        source_video_path: plan.presenter?.bucket === SOURCE_BUCKET ? plan.presenter.path : null,
        source_photo_path: photoPaths[0] ?? null,
        ai_generation_id: pending ? plan.pending[0]!.taskId : null,
        ai_provider: pending ? plan.pending[0]!.provider : null,
        voice_audio_path: voicePath,
        script_text: caption,
        tts_text: await applyRussianStress(caption, { format: "unicode" }),
        caption_text: caption,
        language: lang,
        slot_values: input.slot_values,
        credits_charged: cost,
        credits_refunded: false,
      })
      .select(
        "id, template_id, template_name, status, mode, script_text, credits_charged, created_at",
      )
      .single();
    if (error || !row) return rollback(500, "Не удалось поставить ролик в очередь");
    return { ok: true as const, status: 200, job: row, creditsBalance: debit.balance };
  } catch (e) {
    console.error("niche template enqueue failed", e instanceof Error ? e.message : "unknown");
    return rollback(500, "Не удалось запустить сборку, кредиты возвращены");
  }
}

export function readNichePlan(templateJson: unknown): NicheAssemblyPlan | null {
  const p = (templateJson as { x_assembly?: NicheAssemblyPlan } | null)?.x_assembly;
  return p && p.v === 1 ? p : null;
}

async function store(db: any, url: string, path: string, type: string) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`download ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const ct = res.headers.get("content-type") || type;
  const up = await db.storage
    .from(SOURCE_BUCKET)
    .upload(path, bytes, { contentType: ct.split(";")[0], upsert: true });
  if (up.error) throw new Error("upload failed");
}

/** Продвигает ожидающие задачи нишевого шаблона. Возвращает текст ошибки или null. */
export async function advanceNicheRender(
  db: any,
  row: { id: string; user_id: string; template_json: any; created_at: string },
): Promise<string | null> {
  const plan = readNichePlan(row.template_json);
  if (!plan) return null;
  if (Date.now() - Date.parse(row.created_at) > PENDING_TIMEOUT_MS)
    return "Истекло время ожидания генерации";
  const left: PendingTask[] = [];
  for (const t of plan.pending) {
    if (t.kind === "avatar") {
      const { loadModuleKey } = await import("@/lib/module-keys.server");
      const { getHeygenVideo } = await import("@/lib/heygen.server");
      const key = await loadModuleKey(row.user_id, "heygen");
      if (!key) return "Аватар не подключён";
      const st = await getHeygenVideo(key, t.taskId);
      if (st.state === "failed") return "Не удалось создать видео аватара";
      if (st.state !== "ready") {
        left.push(t);
        continue;
      }
      const path = `${row.user_id}/video-templates/avatar-${row.id}.mp4`;
      await store(db, st.url, path, "video/mp4");
      plan.presenter = { bucket: SOURCE_BUCKET, path };
    } else {
      const st = await getRoutedTask(t.taskId, { _provider: t.provider ?? undefined });
      if (st.state === "fail") return "Не удалось создать готовый интерьер";
      if (st.state === "pending") {
        left.push(t);
        continue;
      }
      const url = st.urls[0];
      if (!url) return "Не удалось создать готовый интерьер";
      const path = `${row.user_id}/video-templates/interior-${row.id}-${t.index}.jpg`;
      await store(db, url, path, "image/jpeg");
      plan.after[t.index] = { bucket: SOURCE_BUCKET, path };
    }
  }
  plan.pending = left;
  await db
    .from("video_template_renders")
    .update({
      template_json: { ...row.template_json, x_assembly: plan },
      ...(left.length ? {} : { status: "queued", stage: "montage" }),
      updated_at: new Date().toISOString(),
    })
    .eq("id", row.id)
    .eq("status", "generating_video");
  return null;
}

/** Подписанные ссылки сцен для рендер-воркера. */
export async function signNicheAssembly(
  db: any,
  plan: NicheAssemblyPlan,
  format: string,
  toUrl: (u: string) => string,
): Promise<{ presenter: string | null; assembly: AssemblyScene[] | null }> {
  const sign = async (r: MediaRef | null) => {
    if (!r) return null;
    const { data } = await db.storage.from(r.bucket).createSignedUrl(r.path, 3600);
    if (!data?.signedUrl) throw new Error("sign failed");
    return toUrl(data.signedUrl);
  };
  const presenter = await sign(plan.presenter);
  if (format === "avatar_voice") return { presenter, assembly: null };
  const photos = (await Promise.all(plan.photos.map(sign))) as string[];
  const after = await Promise.all(plan.after.map(sign));
  const floorplan = await sign(plan.floorplan);
  return {
    presenter,
    assembly: planAssembly({
      format: format === "hybrid" ? "hybrid" : "object_scenes",
      photos,
      after,
      floorplan,
      presenter,
    }),
  };
}
