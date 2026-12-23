import { supabase } from "@/integrations/supabase/client";
import { clearGeneratedCache } from "./generated-cache";
import { captureVideoPoster } from "./video-preview";
import { rememberYappingPreview } from "./yapping-preview-cache";
import { beginYappingRecordingUpload, finishYappingRecordingUpload, saveYappingRecordingPoster } from "./yapping-recording.functions";
import {
  normalizeYappingAspect,
  validYappingRecordingSize,
  yappingRecordingMime,
  YAPPING_RECORDING_BUCKET,
  type YappingAspectRatio,
} from "./yapping-recording";
export { YAPPING_RECORDING_MAX_BYTES } from "./yapping-recording";

const sessions = new WeakMap<Blob, { id: string; pending?: Promise<{ id: string }> }>();

async function keepLocalPreview(id: string, file: Blob, poster: string | null) {
  rememberYappingPreview(id, {
    ...(poster ? { poster } : {}),
    videoUrl: URL.createObjectURL(file),
  });
  if (!poster) return;
  await saveYappingRecordingPoster({ data: { id, dataUrl: poster } }).catch(() => undefined);
}

/** Uploads directly to the owner's private slot, then saves to My Content; the same Blob can retry safely. */
export function saveYappingRecording(file: Blob, options?: { aspect?: YappingAspectRatio }): Promise<{ id: string }> {
  const mime = yappingRecordingMime(file.type);
  if (!mime || !validYappingRecordingSize(file.size)) return Promise.reject(new Error("invalid"));
  let session = sessions.get(file);
  if (!session) {
    session = { id: crypto.randomUUID() };
    sessions.set(file, session);
  }
  if (session.pending) return session.pending;
  const { id } = session;
  const pending = (async () => {
    // Кадр снимаем с локального файла параллельно с загрузкой: в «Мой контент» превью не ждёт весь ролик.
    const posterTask = captureVideoPoster(file, 3500).catch(() => null);
    const prepared = await beginYappingRecordingUpload({ data: { id, mime, size: file.size } });
    if (!prepared.ok) throw new Error(prepared.error);
    if (prepared.state === "ready") {
      await keepLocalPreview(id, file, await posterTask);
      clearGeneratedCache();
      return { id: prepared.id };
    }
    const typedFile = file.type === mime ? file : new Blob([file], { type: mime });
    // A lost success response or already-occupied immutable slot is recoverable by finalizing once.
    let failed = false;
    try {
      const { error } = await supabase.storage.from(YAPPING_RECORDING_BUCKET)
        .uploadToSignedUrl(prepared.path, prepared.token, typedFile, { contentType: mime, upsert: false });
      failed = Boolean(error);
    } catch {
      failed = true;
    }
    const aspect = options?.aspect ? normalizeYappingAspect(options.aspect) : undefined;
    const result = await finishYappingRecordingUpload({ data: aspect ? { id, aspect } : { id } });
    if (!result.ok) throw new Error(failed && result.error === "not_uploaded" ? "upload" : result.error);
    await keepLocalPreview(id, file, await posterTask);
    clearGeneratedCache();
    return { id: result.id };
  })();
  session.pending = pending;
  void pending.finally(() => { if (session.pending === pending) delete session.pending; }).catch(() => undefined);
  return pending;
}
