/**
 * Длина аудио/видео в секундах через ffprobe (для цены аватара: провайдер считает аватар за секунду речи).
 * Только сервер. Если определить не удалось - null.
 */
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const STORAGE_PREFIX = "storage://chat-attachments/";

export async function probeDurationSeconds(bytes: Uint8Array): Promise<number | null> {
  let dir: string | null = null;
  try {
    dir = await mkdtemp(join(tmpdir(), "xr-dur-"));
    const file = join(dir, "media.bin");
    await writeFile(file, bytes);
    const { stdout } = await execFileAsync(
      "ffprobe",
      ["-v", "error", "-show_entries", "format=duration", "-of", "json", file],
      { timeout: 20_000 },
    );
    const parsed = JSON.parse(stdout || "{}") as { format?: { duration?: string } };
    const d = Number(parsed.format?.duration);
    return Number.isFinite(d) && d > 0 ? d : null;
  } catch {
    return null;
  } finally {
    if (dir) await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/** Длина своего аудио-референса пользователя (storage:// или подписанная ссылка нашего хранилища). */
export async function refDurationSeconds(ref: string, userId: string): Promise<number | null> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let bytes: Uint8Array | null = null;
    if (ref.startsWith(STORAGE_PREFIX)) {
      const path = ref.slice(STORAGE_PREFIX.length);
      if (!path.startsWith(`${userId}/`) || path.includes("..")) return null;
      const { data } = await supabaseAdmin.storage.from("chat-attachments").download(path);
      if (data) bytes = new Uint8Array(await data.arrayBuffer());
    } else {
      const { resolveRefUrl } = await import("./content-generation.server");
      const url = await resolveRefUrl(ref, userId);
      if (!url) return null;
      const res = await fetch(url);
      if (res.ok) bytes = new Uint8Array(await res.arrayBuffer());
    }
    if (!bytes || bytes.byteLength === 0 || bytes.byteLength > 120 * 1024 * 1024) return null;
    return probeDurationSeconds(bytes);
  } catch {
    return null;
  }
}
