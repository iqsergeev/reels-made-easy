/**
 * Свои клонированные голоса: создание из разрешённого аудиореференса, список, удаление и озвучка.
 * Референс хранится в нашем хранилище, наружу отдаётся только устойчивый voiceId и образец на xreels.one.
 * Кредиты за создание голоса списываются у всех, включая админов; при сбое возвращаются.
 */
import { execFile } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { createKieTask, getKieTask, isKieConfigured } from "./kie-client.server";
import { looksLikeMp3 } from "./kie-voiceover.server";
import type { SavedVoice, VoiceoverLanguage } from "./voiceover";
import {
  VOICE_CLONE_CREDITS,
  VOICE_CLONE_MAX_PER_USER,
  VOICE_CLONE_PREVIEW_TEXT,
  VOICE_REF_MAX_BYTES,
  VOICE_REF_MAX_SECONDS,
  VOICE_REF_MIN_SECONDS,
  cleanVoiceName,
  cloneSpeechPrompt,
  isPublicHttpsUrl,
  newClonedVoiceId,
} from "./voice-clone";

const run = promisify(execFile);
const BUCKET = "chat-attachments";
export const CLONE_TTS_MODEL = "bytedance/seed-audio-1-5-text-to-audio";

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Озвучка текста голосом из аудиореференса. Возвращает MP3. */
export async function synthesizeWithReference(
  referenceUrl: string,
  text: string,
  language: VoiceoverLanguage,
  fetchImpl: FetchLike = fetch,
  opts: { timeoutMs?: number; intervalMs?: number } = {},
): Promise<
  { ok: true; audio: Uint8Array } | { ok: false; error: "auth" | "credits" | "provider" }
> {
  if (!isKieConfigured()) return { ok: false, error: "provider" };
  const { applyRussianStress } = await import("./russian-stress");
  const spoken = language === "ru" ? await applyRussianStress(text, { format: "unicode" }) : text;
  const created = await createKieTask(
    {
      model: CLONE_TTS_MODEL,
      input: {
        prompt: cloneSpeechPrompt(spoken, language),
        reference_audio_urls: [referenceUrl],
        output_format: "mp3",
      },
    },
    fetchImpl,
  );
  if (!created.ok) {
    if (created.error === "auth") return { ok: false, error: "auth" };
    if (created.error === "no_credits") return { ok: false, error: "credits" };
    console.error("voice clone: task was not created");
    return { ok: false, error: "provider" };
  }
  const timeoutMs = opts.timeoutMs ?? 240_000;
  const intervalMs = opts.intervalMs ?? 3_000;
  const started = Date.now();
  let url: string | null = null;
  while (Date.now() - started < timeoutMs) {
    const st = await getKieTask(created.taskId, fetchImpl);
    if (st.state === "success") {
      url = st.urls[0] ?? null;
      break;
    }
    if (st.state === "fail") {
      console.error("voice clone: task failed");
      return { ok: false, error: "provider" };
    }
    await sleep(intervalMs);
  }
  if (!url) return { ok: false, error: "provider" };
  try {
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(60_000) });
    if (!res.ok) return { ok: false, error: "provider" };
    const audio = new Uint8Array(await res.arrayBuffer());
    if (audio.byteLength < 1024 || !looksLikeMp3(audio)) {
      console.error("voice clone: result is not audio");
      return { ok: false, error: "provider" };
    }
    return { ok: true, audio };
  } catch {
    return { ok: false, error: "provider" };
  }
}

/** Приводит референс к MP3 моно 24 кГц и обрезает до 30 секунд. null - файл не читается как аудио. */
export async function normalizeReference(
  bytes: Uint8Array,
): Promise<{ audio: Uint8Array; seconds: number } | null> {
  let dir: string | null = null;
  try {
    dir = await mkdtemp(join(tmpdir(), "xr-vclone-"));
    const src = join(dir, "in.bin");
    const dst = join(dir, "ref.mp3");
    await writeFile(src, bytes);
    await run(
      "ffmpeg",
      [
        "-v",
        "error",
        "-y",
        "-i",
        src,
        "-vn",
        "-t",
        String(VOICE_REF_MAX_SECONDS),
        "-ac",
        "1",
        "-ar",
        "24000",
        "-b:a",
        "96k",
        "-map_metadata",
        "-1",
        dst,
      ],
      { timeout: 60_000 },
    );
    const out = new Uint8Array(await readFile(dst));
    if (out.byteLength < 1000 || !looksLikeMp3(out)) return null;
    const { stdout } = await run(
      "ffprobe",
      ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", dst],
      { timeout: 20_000 },
    );
    const seconds = Number(String(stdout).trim());
    if (!Number.isFinite(seconds) || seconds <= 0) return null;
    return { audio: out, seconds };
  } catch {
    return null;
  } finally {
    if (dir) await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

type Row = {
  voice_id: string;
  name: string;
  provider_ref: string;
  preview_url: string | null;
  preview_path: string | null;
  created_at: string;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;

async function db() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as {
    from: (t: string) => Loose;
    storage: Loose;
  };
}

export type ClonedVoice = SavedVoice & { own: true; createdAt: string };

function toSaved(r: Row): ClonedVoice {
  return {
    voiceId: r.voice_id,
    name: r.name,
    language: "ru",
    gender: null,
    description: "свой голос",
    previewUrl: r.preview_url,
    source: "cloned",
    own: true,
    createdAt: r.created_at,
  };
}

/** Свои голоса пользователя, новые сверху. */
export async function listClonedVoices(userId: string): Promise<ClonedVoice[]> {
  try {
    const d = await db();
    const { data, error } = await d
      .from("user_cloned_voices")
      .select("voice_id, name, provider_ref, preview_url, preview_path, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(VOICE_CLONE_MAX_PER_USER);
    if (error || !data) return [];
    const rows = await Promise.all((data as Row[]).map(freshPreview));
    return rows.map(toSaved);
  } catch {
    return [];
  }
}

/** Свой голос пользователя по voiceId вместе с путём референса. Чужие голоса не находятся. */
export async function findClonedVoice(
  userId: string,
  voiceId: string,
): Promise<(ClonedVoice & { referencePath: string }) | null> {
  try {
    const d = await db();
    const { data, error } = await d
      .from("user_cloned_voices")
      .select("voice_id, name, provider_ref, preview_url, preview_path, created_at")
      .eq("user_id", userId)
      .eq("voice_id", voiceId.trim())
      .maybeSingle();
    if (error || !data) return null;
    const r = await freshPreview(data as Row);
    return { ...toSaved(r), referencePath: r.provider_ref };
  } catch {
    return null;
  }
}

/** Свежая ссылка на образец: сохранённая ссылка живёт 7 дней, поэтому подписываем заново. */
async function freshPreview(r: Row): Promise<Row> {
  if (!r.preview_path) return r;
  const url = await signedPublicUrl(r.preview_path, "xreels-voice-" + r.voice_id + ".mp3").catch(
    () => null,
  );
  return url ? { ...r, preview_url: url } : r;
}

async function signedPublicUrl(path: string, download?: string): Promise<string | null> {
  const d = await db();
  const signed = await d.storage
    .from(BUCKET)
    .createSignedUrl(path, 7 * 86_400, download ? { download } : undefined);
  if (!signed.data?.signedUrl) return null;
  return (await import("./mcp-references.server")).publicStorageUrl(signed.data.signedUrl);
}

/** Озвучка своим голосом: референс подписывается на короткое время только для синтеза. */
export async function synthesizeClonedVoice(
  referencePath: string,
  text: string,
  language: VoiceoverLanguage,
): Promise<
  { ok: true; audio: Uint8Array } | { ok: false; error: "auth" | "credits" | "provider" }
> {
  const d = await db();
  const signed = await d.storage.from(BUCKET).createSignedUrl(referencePath, 3600);
  if (!signed.data?.signedUrl) return { ok: false, error: "provider" };
  const url = (await import("./mcp-references.server")).publicStorageUrl(signed.data.signedUrl);
  return synthesizeWithReference(url, text, language);
}

async function downloadUrl(url: string): Promise<Uint8Array | { error: string }> {
  if (!isPublicHttpsUrl(url))
    return { error: "audioUrl должна быть публичной https-ссылкой на аудио." };
  try {
    const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(60_000) });
    if (!res.ok)
      return { error: "Не получилось скачать аудио по ссылке audioUrl (код " + res.status + ")." };
    if (res.url && !isPublicHttpsUrl(res.url))
      return { error: "audioUrl должна быть публичной https-ссылкой на аудио." };
    const len = Number(res.headers.get("content-length") ?? 0);
    if (len > VOICE_REF_MAX_BYTES) return { error: "Аудиореференс больше 15 МБ." };
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength > VOICE_REF_MAX_BYTES) return { error: "Аудиореференс больше 15 МБ." };
    if (buf.byteLength < 1000)
      return { error: "Файл по ссылке audioUrl пустой или слишком короткий." };
    return buf;
  } catch {
    return { error: "Не получилось скачать аудио по ссылке audioUrl." };
  }
}

export type CloneVoiceInput = {
  name?: string | undefined;
  audioUrl?: string | undefined;
  fileId?: string | undefined;
  consent?: boolean | undefined;
  permissionConfirmed?: boolean | undefined;
  dryRun?: boolean | undefined;
  estimateOnly?: boolean | undefined;
};

export type CloneVoiceResult =
  { ok: true; payload: Record<string, unknown> } | { ok: false; message: string };

const PRICING_NOTE =
  "Создание своего голоса вместе с образцом - " +
  VOICE_CLONE_CREDITS +
  " кредитов. Озвучка этим голосом - 4 кредита за каждые начатые 30 секунд речи, минимум 1 кредит.";

export async function cloneVoiceForMcp(
  userId: string,
  input: CloneVoiceInput,
): Promise<CloneVoiceResult> {
  const name = cleanVoiceName(input.name);
  if (!name)
    return {
      ok: false,
      message: "Передай name - название голоса, до 80 символов. Например: Никита.",
    };
  const audioUrl = (input.audioUrl ?? "").trim();
  const fileId = (input.fileId ?? "").trim();
  if (!audioUrl && !fileId)
    return {
      ok: false,
      message:
        "Передай аудиореференс: audioUrl (публичная https-ссылка на MP3, WAV, M4A или OGG) или fileId загруженного файла из upload_media.",
    };
  const dry = Boolean(input.dryRun || input.estimateOnly);
  const consent = input.consent === true || input.permissionConfirmed === true;
  if (!dry && !consent)
    return {
      ok: false,
      message:
        "Подтверди, что у тебя есть разрешение на использование этого голоса: передай consent: true. Без разрешения голос не создаётся.",
    };

  if (!fileId && !isPublicHttpsUrl(audioUrl))
    return { ok: false, message: "audioUrl должна быть публичной https-ссылкой на аудио." };

  const credits = await import("./credits.server");
  const d = await db();
  const balance = (await credits.ensureUserCredits(d as never, userId)).balance;

  // Референс: читаем и проверяем до любого списания.
  let bytes: Uint8Array;
  if (fileId) {
    const refs = await import("./mcp-references.server");
    const src = await refs.findSource(userId, fileId);
    if (!src || src.type !== "audio")
      return {
        ok: false,
        message:
          "Файл fileId не найден среди твоих загрузок или это не аудио. Загрузи аудио через upload_media.",
      };
    const got = await refs.downloadSource(src, VOICE_REF_MAX_BYTES);
    if (!got)
      return { ok: false, message: "Не получилось прочитать файл fileId или он больше 15 МБ." };
    bytes = got;
  } else {
    const got = await downloadUrl(audioUrl);
    if (!(got instanceof Uint8Array)) return { ok: false, message: got.error };
    bytes = got;
  }
  const ref = await normalizeReference(bytes);
  if (!ref)
    return {
      ok: false,
      message:
        "Не получилось прочитать аудиореференс. Подойдут MP3, WAV, M4A, AAC или OGG с чистой речью.",
    };
  if (ref.seconds < VOICE_REF_MIN_SECONDS)
    return {
      ok: false,
      message:
        "Аудиореференс слишком короткий: нужно от " +
        VOICE_REF_MIN_SECONDS +
        " до " +
        VOICE_REF_MAX_SECONDS +
        " секунд чистой речи одного голоса.",
    };

  const existing = await listClonedVoices(userId);
  if (existing.length >= VOICE_CLONE_MAX_PER_USER)
    return {
      ok: false,
      message:
        "У тебя уже " +
        VOICE_CLONE_MAX_PER_USER +
        " своих голосов. Удали ненужный через delete_voice.",
    };

  const estimate = {
    name,
    referenceSeconds: Math.round(ref.seconds * 10) / 10,
    cloneCredits: VOICE_CLONE_CREDITS,
    balance,
    balanceAfterIfRun: balance - VOICE_CLONE_CREDITS,
    enoughCredits: balance >= VOICE_CLONE_CREDITS,
    pricing: PRICING_NOTE,
  };
  if (dry)
    return {
      ok: true,
      payload: {
        dryRun: true,
        ...estimate,
        consentRequired: true,
        next: "Если стоимость подходит и у тебя есть разрешение на использование голоса, вызови clone_voice с теми же name и аудиореференсом и consent: true.",
      },
    };

  const gen = await import("./content-generation.server");
  const block = await gen.checkGenerationAccess(userId);
  if (block === "subscription")
    return { ok: false, message: "Создание своего голоса работает по подписке." };
  if (block)
    return {
      ok: false,
      message: "Создание голоса сейчас недоступно. Попробуй ещё раз через минуту.",
    };
  if (!isKieConfigured())
    return {
      ok: false,
      message: "Создание голоса сейчас недоступно. Попробуй ещё раз через минуту.",
    };
  if (balance < VOICE_CLONE_CREDITS)
    return {
      ok: false,
      message:
        "Кредитов не хватает: нужно " +
        VOICE_CLONE_CREDITS +
        ", на балансе " +
        balance +
        ". Голос не создан и ничего не списано.",
    };

  const debit = await credits.debitCredits(
    d as never,
    userId,
    VOICE_CLONE_CREDITS,
    "voice_clone:" + name.slice(0, 60),
  );
  if (!debit.ok)
    return {
      ok: false,
      message:
        debit.reason === "insufficient"
          ? "Кредитов не хватает, голос не создан и ничего не списано."
          : "Не получилось списать кредиты. Голос не создан, попробуй ещё раз.",
    };
  const refund = () =>
    credits
      .refundCredits(d as never, userId, VOICE_CLONE_CREDITS, "voice_clone_refund")
      .catch(() => undefined);

  const voiceId = newClonedVoiceId(randomBytes(12).toString("hex"));
  const refPath = userId + "/voice-clone/" + voiceId + "-ref.mp3";
  const uploaded: string[] = [];
  const cleanup = async () => {
    if (uploaded.length)
      await d.storage
        .from(BUCKET)
        .remove(uploaded)
        .catch(() => undefined);
  };
  const failWith = async (message: string): Promise<CloneVoiceResult> => {
    await refund();
    await cleanup();
    return { ok: false, message };
  };

  const up = await d.storage
    .from(BUCKET)
    .upload(refPath, ref.audio, { contentType: "audio/mpeg", upsert: false });
  if (up.error)
    return failWith("Не получилось сохранить аудиореференс. Кредиты возвращены, попробуй ещё раз.");
  uploaded.push(refPath);
  const refUrl = await signedPublicUrl(refPath);
  if (!refUrl)
    return failWith(
      "Не получилось подготовить аудиореференс. Кредиты возвращены, попробуй ещё раз.",
    );

  const preview = await synthesizeWithReference(refUrl, VOICE_CLONE_PREVIEW_TEXT, "ru");
  if (!preview.ok)
    return failWith(
      "Не получилось создать голос по этому аудиореференсу. Кредиты возвращены, попробуй другую запись: чистая речь одного голоса без музыки и шума.",
    );

  const fileIdOut = randomUUID();
  const previewPath = userId + "/voiceover/" + fileIdOut + ".mp3";
  const upP = await d.storage
    .from(BUCKET)
    .upload(previewPath, preview.audio, { contentType: "audio/mpeg", upsert: false });
  if (upP.error)
    return failWith(
      "Не получилось сохранить образец голоса. Кредиты возвращены, попробуй ещё раз.",
    );
  uploaded.push(previewPath);
  const previewUrl = await signedPublicUrl(previewPath, "xreels-voice-" + voiceId + ".mp3");
  if (!previewUrl)
    return failWith(
      "Не получилось сохранить образец голоса. Кредиты возвращены, попробуй ещё раз.",
    );

  const ins = await d
    .from("user_cloned_voices")
    .insert({
      user_id: userId,
      name,
      voice_id: voiceId,
      provider_ref: refPath,
      preview_url: previewUrl,
      preview_path: previewPath,
    })
    .select("created_at")
    .maybeSingle();
  if (ins.error)
    return failWith("Не получилось сохранить голос. Кредиты возвращены, попробуй ещё раз.");

  return {
    ok: true,
    payload: {
      voiceId,
      name,
      own: true,
      source: "cloned",
      previewUrl,
      referenceSeconds: estimate.referenceSeconds,
      cloneCredits: VOICE_CLONE_CREDITS,
      creditsCharged: VOICE_CLONE_CREDITS,
      balanceAfter: debit.balance,
      createdAt:
        (ins.data as { created_at?: string } | null)?.created_at ?? new Date().toISOString(),
      pricing: PRICING_NOTE,
      next: "Голос появился в list_voices с пометкой own: true. Передай этот voiceId в estimate_voiceover или generate_voiceover, чтобы озвучить реплики в кадре и за кадром.",
    },
  };
}

export async function deleteVoiceForMcp(
  userId: string,
  voiceIdRaw: string | undefined,
): Promise<CloneVoiceResult> {
  const voiceId = (voiceIdRaw ?? "").trim();
  if (!voiceId) return { ok: false, message: "Передай voiceId своего голоса из list_voices." };
  const found = await findClonedVoice(userId, voiceId);
  if (!found)
    return {
      ok: false,
      message: "Своего голоса с таким voiceId нет. Встроенные голоса удалить нельзя.",
    };
  const d = await db();
  const { data } = await d
    .from("user_cloned_voices")
    .select("preview_path")
    .eq("user_id", userId)
    .eq("voice_id", voiceId)
    .maybeSingle();
  const del = await d
    .from("user_cloned_voices")
    .delete()
    .eq("user_id", userId)
    .eq("voice_id", voiceId);
  if (del.error) return { ok: false, message: "Не получилось удалить голос. Попробуй ещё раз." };
  const paths = [
    found.referencePath,
    (data as { preview_path?: string | null } | null)?.preview_path,
  ].filter((p): p is string => typeof p === "string" && p.startsWith(userId + "/"));
  if (paths.length)
    await d.storage
      .from(BUCKET)
      .remove(paths)
      .catch(() => undefined);
  return { ok: true, payload: { deleted: true, voiceId, name: found.name } };
}
