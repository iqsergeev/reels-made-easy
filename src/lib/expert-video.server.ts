/**
 * «Экспертное видео»: сценарий по базе знаний, озвучка своим голосом сайта,
 * портрет + речь уходят в говорящий аватар, готовый файл - в «Мой контент».
 */
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildKieTask } from "./kie-client.server";
import {
  EXPERT_SCRIPT_MAX,
  EXPERT_TOPIC_MAX,
  EXPERT_VIDEO_MODEL,
  cleanExpertScript,
  expertCaptionsSrt,
  expertSpeechSeconds,
  fallbackExpertScript,
  resolveExpertVoiceId,
} from "./expert-video";
import type { ExpertVoiceKind } from "./expert-own";

export type ExpertCreateError =
  | "subscription"
  | "limit"
  | "unavailable"
  | "voice"
  | "photo"
  | "script"
  | "busy"
  | "save"
  | "later"
  | "no_credits"
  | "own_voice"
  | "own_avatar";

export async function writeExpertScript(opts: {
  userId: string;
  topic: string;
  lang: "ru" | "en";
}): Promise<{ ok: true; script: string } | { ok: false; error: "topic" | "failed" }> {
  const topic = opts.topic.replace(/\s+/g, " ").trim().slice(0, EXPERT_TOPIC_MAX);
  if (topic.length < 3) return { ok: false, error: "topic" };
  let about = "";
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { loadAuthorContext } = await import("./author-context.server");
    const ctx = await loadAuthorContext(supabaseAdmin, {
      userId: opts.userId,
      accountId: null,
      format: "script",
      purpose: "draft",
      lang: opts.lang,
    });
    about = ctx?.input?.slice(0, 1200) ?? "";
  } catch {
    about = "";
  }
  try {
    const { generateResponse } = await import("./ai-gateway.server");
    const res = await generateResponse({
      model: "openai/gpt-6-astra",
      instructions: [
        opts.lang === "en"
          ? "Write a talking-head expert video script that a person will speak to camera."
          : "Напиши сценарий экспертного ролика, который человек произнесёт в камеру.",
        opts.lang === "en"
          ? "Length: 30-45 seconds of speech, about 70-110 words. Informal you. Short dash only."
          : "Длина: 30-45 секунд речи, примерно 70-110 слов. Обращение на «ты». Только короткое тире.",
        opts.lang === "en"
          ? "No service names, no hashtags, no stage directions. Return only the spoken text."
          : "Без названий сервисов, без хештегов и ремарок. Верни только текст, который нужно сказать.",
        about
          ? (opts.lang === "en" ? "Author knowledge base:" : "База знаний о тебе:") + " " + about
          : "",
      ]
        .filter(Boolean)
        .join(" "),
      input: topic,
      max_output_tokens: 400,
    });
    const script = cleanExpertScript(res.output_text ?? "");
    if (script.length >= 80) return { ok: true, script };
  } catch (e) {
    console.error("expert script failed", e instanceof Error ? e.message : "unknown");
  }
  return { ok: true, script: fallbackExpertScript(topic, opts.lang, about) };
}

async function uploadSpeech(userId: string, audio: Uint8Array): Promise<string | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const path = `${userId}/expert/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.mp3`;
  const up = await supabaseAdmin.storage
    .from("chat-attachments")
    .upload(path, audio, { contentType: "audio/mpeg", upsert: false });
  if (up.error) {
    console.error("expert speech upload failed", up.error.message);
    return null;
  }
  return `storage://chat-attachments/${path}`;
}

export async function startExpertVideo(opts: {
  userId: string;
  photoRef?: string | undefined;
  script: string;
  voiceId: string;
  captions: boolean;
  voiceKind?: ExpertVoiceKind | undefined;
  myAvatarId?: string | undefined;
  moduleAvatarId?: string | undefined;
}): Promise<{ ok: true; id: string } | { ok: false; error: ExpertCreateError; cap?: number }> {
  const { canUseLegacyProduction } = await import("./production-launch.server");
  if (!(await canUseLegacyProduction(opts.userId))) return { ok: false, error: "later" };
  const gen = await import("./content-generation.server");
  const block = await gen.checkGenerationAccess(opts.userId);
  if (block === "subscription") return { ok: false, error: "subscription" };
  if (block) return { ok: false, error: "unavailable" };

  const script = cleanExpertScript(opts.script);
  if (script.length < 20 || script.length > EXPERT_SCRIPT_MAX)
    return { ok: false, error: "script" };

  const own = await import("./expert-own.server");
  const voiceKind: ExpertVoiceKind = opts.voiceKind ?? "preset";

  // Свой аватар из подключённого модуля: ролик собирает модуль пользователя, фото не нужно.
  if (opts.moduleAvatarId) {
    return startExpertModuleAvatar({
      userId: opts.userId,
      moduleAvatarId: opts.moduleAvatarId,
      script,
      voiceId: opts.voiceId,
      voiceKind,
      captions: opts.captions,
    });
  }

  let photoRef = opts.photoRef ?? "";
  if (opts.myAvatarId) {
    const ref = await own.resolveMyAvatarPhotoRef(opts.userId, opts.myAvatarId);
    if (!ref) return { ok: false, error: "own_avatar" };
    photoRef = ref;
  }
  if (!photoRef) return { ok: false, error: "photo" };
  const photoUrl = await gen.resolveRefUrl(photoRef, opts.userId);
  if (!photoUrl) return { ok: false, error: "photo" };

  const tts = await own.synthesizeExpertSpeech(opts.userId, voiceKind, opts.voiceId, script);
  if (!tts.ok) return { ok: false, error: tts.error };
  const speechRef = await uploadSpeech(opts.userId, tts.audio);
  if (!speechRef) return { ok: false, error: "save" };
  const speechUrl = await gen.resolveRefUrl(speechRef, opts.userId);
  if (!speechUrl) return { ok: false, error: "save" };

  const built = buildKieTask({
    model: EXPERT_VIDEO_MODEL,
    prompt: script,
    aspect: "9:16",
    params: {},
    refs: { speaker: [photoUrl], speech: [speechUrl] },
  });
  if (!built.ok) return { ok: false, error: "photo" };

  // Цена аватара - за секунду речи, 1 к 1 с ценой провайдера. Списываем со всех аккаунтов, включая админов.
  const { probeDurationSeconds } = await import("./media-duration.server");
  const { contentModel, contentUnitCost } = await import("./content-models");
  const speechSeconds = (await probeDurationSeconds(tts.audio)) ?? expertSpeechSeconds(script);
  const cost = contentUnitCost(contentModel(EXPERT_VIDEO_MODEL), { speechSeconds });
  const { supabaseAdmin: creditsDb } = await import("@/integrations/supabase/client.server");
  const { debitCredits, refundCredits } = await import("./credits.server");
  const debit = await debitCredits(
    creditsDb as never,
    opts.userId,
    cost,
    `content:${EXPERT_VIDEO_MODEL}:expert`,
  );
  if (!debit.ok)
    return { ok: false, error: debit.reason === "insufficient" ? "no_credits" : "save" };

  const task = await gen.createKieTask(built.body);
  if (!task.ok) {
    await refundCredits(
      creditsDb as never,
      opts.userId,
      cost,
      `content_start_refund:${EXPERT_VIDEO_MODEL}`,
    ).catch(() => undefined);
    return { ok: false, error: task.error === "busy" ? "busy" : "unavailable" };
  }

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: row, error } = await supabaseAdmin
    .from("generated_content")
    .insert({
      user_id: opts.userId,
      kind: "avatar",
      model: EXPERT_VIDEO_MODEL,
      prompt: script,
      params: {
        expert: true,
        photo_ref: photoRef,
        ...(opts.myAvatarId ? { my_avatar_id: opts.myAvatarId } : {}),
        voice_kind: voiceKind,
        speech_ref: speechRef,
        voice_id: voiceKind === "preset" ? resolveExpertVoiceId(opts.voiceId) : opts.voiceId,
        captions: opts.captions,
        seconds: Math.round(speechSeconds),
        speechSeconds,
        _credits_charged: cost,
        _credits_refunded: false,
      },
      status: "processing",
      aspect: "9:16",
      task_id: task.taskId,
    } as never)
    .select("id")
    .single();
  if (error || !row) {
    console.error("expert video insert failed", error?.message);
    await refundCredits(
      creditsDb as never,
      opts.userId,
      cost,
      `content_start_refund:${EXPERT_VIDEO_MODEL}`,
    ).catch(() => undefined);
    return { ok: false, error: "save" };
  }
  const id = (row as { id: string }).id;
  gen.pollInBackground({
    id,
    user_id: opts.userId,
    kind: "avatar",
    task_id: task.taskId,
    status: "processing",
    created_at: new Date().toISOString(),
  });
  return { ok: true, id };
}

/**
 * Ролик со своим аватаром из подключённого модуля аватаров пользователя.
 * Озвучка готовится заранее выбранным голосом (с русскими ударениями) и передаётся готовой записью,
 * поэтому свой голос звучит и здесь. Как и в самом модуле, кредиты xReels за такой ролик не списываются:
 * генерацию оплачивает аккаунт модуля пользователя.
 */
async function startExpertModuleAvatar(opts: {
  userId: string;
  moduleAvatarId: string;
  script: string;
  voiceId: string;
  voiceKind: ExpertVoiceKind;
  captions: boolean;
}): Promise<{ ok: true; id: string } | { ok: false; error: ExpertCreateError; cap?: number }> {
  const { loadModuleKey } = await import("./module-keys.server");
  const key = await loadModuleKey(opts.userId, "heygen");
  if (!key) return { ok: false, error: "own_avatar" };
  const own = await import("./expert-own.server");
  const tts = await own.synthesizeExpertSpeech(
    opts.userId,
    opts.voiceKind,
    opts.voiceId,
    opts.script,
  );
  if (!tts.ok) return { ok: false, error: tts.error };
  const hg = await import("./heygen.server");
  const up = await hg.uploadHeygenAsset(key, tts.audio, "audio/mpeg", "speech.mp3");
  if (!up.ok) return { ok: false, error: up.error === "auth" ? "own_avatar" : "unavailable" };
  const created = await hg.createHeygenVideo(
    key,
    {
      source: { kind: "avatar", avatarId: opts.moduleAvatarId },
      script: opts.script,
      voice: { kind: "audio", assetId: up.assetId },
      aspect: "9:16",
      resolution: "1080p",
      captions: opts.captions,
      title: "xReels - " + opts.script.slice(0, 40),
    },
    crypto.randomUUID(),
  );
  if (!created.ok) {
    console.error("expert module avatar start failed", created.error, created.message);
    return { ok: false, error: created.error === "busy" ? "busy" : "unavailable" };
  }
  const { AVATAR_MODEL_ID, HEYGEN_TASK_PREFIX } = await import("./avatar-video");
  const { probeDurationSeconds } = await import("./media-duration.server");
  const { expertSpeechSeconds } = await import("./expert-video");
  const speechSeconds = (await probeDurationSeconds(tts.audio)) ?? expertSpeechSeconds(opts.script);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: row, error } = await supabaseAdmin
    .from("generated_content")
    .insert({
      user_id: opts.userId,
      kind: "avatar",
      model: AVATAR_MODEL_ID,
      prompt: opts.script,
      params: {
        expert: true,
        provider: "heygen",
        module_avatar_id: opts.moduleAvatarId,
        voice_kind: opts.voiceKind,
        voice_id: opts.voiceId,
        captions: opts.captions,
        seconds: Math.round(speechSeconds),
        speechSeconds,
      },
      status: "processing",
      aspect: "9:16",
      task_id: HEYGEN_TASK_PREFIX + created.videoId,
    } as never)
    .select("id")
    .single();
  if (error || !row) {
    console.error("expert module avatar insert failed", error?.message);
    return { ok: false, error: "save" };
  }
  return { ok: true, id: (row as { id: string }).id };
}

function runFfmpeg(args: string[]): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn("ffmpeg", args, { stdio: "ignore" });
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      resolve(false);
    }, 90_000);
    child.on("error", () => {
      clearTimeout(timer);
      resolve(false);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve(code === 0);
    });
  });
}

/** Вшивает субтитры в готовый mp4. Если ffmpeg недоступен, оставляем исходный файл. */
export async function burnExpertCaptions(
  video: Uint8Array,
  script: string,
  durationSec: number,
): Promise<Uint8Array> {
  const srt = expertCaptionsSrt(script, durationSec || expertSpeechSeconds(script) || 30);
  if (!srt.trim()) return video;
  const dir = await mkdtemp(join(tmpdir(), "expert-captions-"));
  try {
    const input = join(dir, "in.mp4");
    const sub = join(dir, "subs.srt");
    const output = join(dir, "out.mp4");
    await writeFile(input, video);
    await writeFile(sub, srt, "utf8");
    const ok = await runFfmpeg([
      "-y",
      "-i",
      input,
      "-vf",
      `subtitles=${sub}:force_style='FontName=Inter,FontSize=18,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,BorderStyle=3,Outline=1,Shadow=0,Alignment=2,MarginV=66'`,
      "-c:a",
      "copy",
      "-movflags",
      "+faststart",
      output,
    ]);
    if (!ok) return video;
    return new Uint8Array(await readFile(output));
  } catch {
    return video;
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

export async function maybeBurnExpertCaptions(
  row: { id: string; user_id: string; kind: string },
  video: Uint8Array,
): Promise<Uint8Array> {
  if (row.kind !== "avatar") return video;
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("generated_content")
      .select("prompt, params")
      .eq("id", row.id)
      .eq("user_id", row.user_id)
      .maybeSingle();
    const rec = data as { prompt?: string; params?: Record<string, unknown> } | null;
    if (!rec?.params || rec.params["expert"] !== true || rec.params["captions"] !== true)
      return video;
    const seconds =
      typeof rec.params["seconds"] === "number"
        ? rec.params["seconds"]
        : expertSpeechSeconds(rec.prompt ?? "");
    return burnExpertCaptions(video, rec.prompt ?? "", seconds);
  } catch {
    return video;
  }
}
