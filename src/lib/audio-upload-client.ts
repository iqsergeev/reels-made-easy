import { supabase } from "@/integrations/supabase/client";

/**
 * Прямая загрузка аудио-референса через сервер (/api/content/audio-upload):
 * автоматически конвертирует .ogg / .m4a / .webm / .aac / .flac -> .mp3 (фолбэк .wav)
 * и сохраняет в библиотеку аудио-референсов пользователя.
 */
export async function uploadAudioAttachment(
  file: File,
): Promise<{ path: string; url: string | null }> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("no-session");
  const form = new FormData();
  form.append("file", file, file.name || "audio");
  const res = await fetch("/api/content/audio-upload", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  if (!res.ok) throw new Error(`audio_upload_${res.status}`);
  const json = (await res.json()) as { ok?: boolean; path?: string; url?: string | null };
  if (!json.ok || !json.path) throw new Error("audio_upload_invalid");
  return { path: json.path, url: typeof json.url === "string" && json.url ? json.url : null };
}
