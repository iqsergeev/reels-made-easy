/**
 * Голосовые и видео из Telegram: распознавание речи (тот же ИИ-шлюз, что у чата) и подложки
 * (то же хранилище и та же таблица, что при загрузке на сайте). Только сервер.
 */
import { REACH_SOURCE_BUCKET, safeFileName } from "../reach-section";
import { videoContentType } from "../upload-queue";

/** Голосовое или кружок длиннее - не распознаём. */
export const VOICE_MAX_SEC = 180;
const STT_MODEL = "openai/gpt-4o-mini-transcribe" as const;

export type SttResult = { ok: true; text: string } | { ok: false; error: string };

export function transcriptText(res: unknown): string {
  if (typeof res === "string") return res.trim();
  if (res && typeof res === "object" && typeof (res as { text?: unknown }).text === "string") {
    return ((res as { text: string }).text ?? "").trim();
  }
  return "";
}

export async function transcribeVoice(
  userId: string,
  audio: Blob,
  fileName: string,
): Promise<SttResult> {
  const { consumeOnboardingAiCall } = await import("../onboarding-chat.functions");
  const quota = await consumeOnboardingAiCall(userId);
  if (!quota.ok) return { ok: false, error: quota.error };
  // Сначала свой сервер распознавания (тот же, что у голоса OKI): без ключей платформы.
  try {
    const { loadLocalVoiceConfig, localTranscribe } = await import("../oki-local-voice.server");
    const cfg = await loadLocalVoiceConfig();
    if (cfg) {
      const heard = await localTranscribe(cfg, new Uint8Array(await audio.arrayBuffer()), audio.type || "audio/ogg", { timeoutMs: 30_000 });
      if (heard) return { ok: true, text: heard.slice(0, 1500) };
    }
  } catch (e) {
    console.error("telegram local stt failed", e instanceof Error ? e.name : "error");
  }
  try {
    const { transcribeAudio } = await import("../ai-gateway.server");
    const file = new File([audio], fileName, { type: audio.type || "audio/ogg" });
    const res = await transcribeAudio({
      model: STT_MODEL,
      file: file as never,
      language: "ru",
    } as never);
    const text = transcriptText(res);
    return text ? { ok: true, text: text.slice(0, 1500) } : { ok: false, error: "empty" };
  } catch (e) {
    console.error("telegram stt failed", e instanceof Error ? e.name : "error");
    return { ok: false, error: "failed" };
  }
}

export type BackingSave = { ok: true; path: string } | { ok: false; error: "format" | "failed" };

/** Видео из чата с ботом - в «Ваши подложки», как загрузка на сайте (первые 10 секунд, если получится). */
export async function saveTelegramBacking(
  userId: string,
  video: Blob,
  rawName: string,
  rawType: string,
): Promise<BackingSave> {
  const name = rawName || "telegram-video.mp4";
  const contentType = videoContentType({ name, type: rawType || video.type || "" });
  if (!contentType) return { ok: false, error: "format" };
  let file = video;
  try {
    if (/mp4|quicktime|m4v/.test(contentType)) {
      const { trimMp4, BACKING_MAX_SEC } = await import("../mp4-trim");
      const cut = await trimMp4(video, BACKING_MAX_SEC);
      if (cut) file = cut.blob;
    }
  } catch {
    // не обрезали - грузим как есть, как и сайт
  }
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const path = `${userId}/${crypto.randomUUID()}-${safeFileName(name)}`;
    const up = await supabaseAdmin.storage
      .from(REACH_SOURCE_BUCKET)
      .upload(path, file, { contentType, upsert: false });
    if (up.error) {
      console.error("telegram backing upload failed", up.error.name ?? "error");
      return { ok: false, error: "failed" };
    }
    const { rememberBackings } = await import("../user-backings.server");
    const db = supabaseAdmin as never;
    await rememberBackings(db, userId, [
      { path, name: name.slice(0, 255), size: file.size, contentType },
    ]);
    try {
      const { loadUnassembledAutopilotItems, runGalleryAutopilot } =
        await import("../gallery-autopilot.server");
      await runGalleryAutopilot({
        db,
        userId,
        items: await loadUnassembledAutopilotItems(db, userId),
        lang: "ru",
      });
    } catch {
      console.error("telegram backing autopilot failed");
    }
    return { ok: true, path };
  } catch (e) {
    console.error("telegram backing save failed", e instanceof Error ? e.name : "error");
    return { ok: false, error: "failed" };
  }
}

export type { AudioRefSave } from "../audio-refs.server";

/** Голосовое или аудио из Telegram -> аудио-референс для «Моего контента» (ogg -> mp3/wav). */
export async function saveTelegramAudioRef(
  userId: string,
  audio: Blob,
  rawName: string,
  rawType: string,
): Promise<import("../audio-refs.server").AudioRefSave> {
  const { saveAudioReference } = await import("../audio-refs.server");
  return saveAudioReference(userId, audio, rawName, rawType);
}
