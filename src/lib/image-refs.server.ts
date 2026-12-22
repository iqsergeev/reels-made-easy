import { CHAT_ATTACH_BUCKET, STORAGE_REF_PREFIX } from "./chat-attachment-parse";
import type { ImageRefItem } from "./image-refs";

const IMAGE_EXT = /\.(jpe?g|png|webp|heic|heif|gif)$/i;
const SIGN_TTL = 60 * 60 * 24;

type Entry = {
  name: string;
  id?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  metadata?: { size?: number } | null;
};

/** Имя без служебного префикса загрузки "<время>-<случайно>-". */
function originalName(name: string): string {
  return name.replace(/^[a-z0-9]+-[a-z0-9]{6}-/i, "");
}

/**
 * Картинки, которые пользователь сам загружал (референсы в панели генерации и вложения в чатах).
 * Лежат в chat-attachments/<uid>/chat/. Одинаковые файлы (то же имя и размер), загруженные повторно, показываем один раз.
 */
export async function listUserImageRefs(userId: string): Promise<ImageRefItem[]> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const bucket = supabaseAdmin.storage.from(CHAT_ATTACH_BUCKET);
    const folder = `${userId}/chat`;
    const { data, error } = await bucket.list(folder, {
      limit: 200,
      sortBy: { column: "created_at", order: "desc" },
    });
    if (error || !data) {
      if (error) console.error("image ref list failed", error.message);
      return [];
    }
    const seen = new Set<string>();
    const picked: { path: string; entry: Entry }[] = [];
    for (const entry of data as Entry[]) {
      if (!entry.name || entry.name.startsWith(".") || !IMAGE_EXT.test(entry.name)) continue;
      const size = entry.metadata?.size;
      const key = size ? `${originalName(entry.name).toLowerCase()}|${size}` : entry.name;
      if (seen.has(key)) continue;
      seen.add(key);
      picked.push({ path: `${folder}/${entry.name}`, entry });
      if (picked.length >= 60) break;
    }
    if (!picked.length) return [];
    const { data: signed } = await bucket.createSignedUrls(
      picked.map((p) => p.path),
      SIGN_TTL,
    );
    const urlByPath = new Map<string, string>();
    for (const s of signed ?? []) if (s.path && s.signedUrl) urlByPath.set(s.path, s.signedUrl);
    const items: ImageRefItem[] = [];
    for (const { path, entry } of picked) {
      const url = urlByPath.get(path);
      if (!url) continue;
      items.push({
        id: entry.id || entry.name,
        name: originalName(entry.name),
        ref: `${STORAGE_REF_PREFIX}${path}`,
        url,
        createdAt: entry.created_at ?? entry.updated_at ?? new Date().toISOString(),
      });
    }
    return items;
  } catch (e) {
    console.error("image ref list error", e instanceof Error ? e.name : "error");
    return [];
  }
}
