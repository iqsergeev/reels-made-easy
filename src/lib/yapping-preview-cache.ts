/**
 * Кадр и локальный файл только что сохранённой записи Яппинга.
 * «Мой контент» открывается сразу после сохранения: без этой памяти карточка снова
 * качает весь WebM/MP4 с сервера, хотя файл ещё лежит в этой вкладке.
 */
type Preview = { poster?: string; videoUrl?: string };

const previews = new Map<string, Preview>();
const MAX = 12;

export function rememberYappingPreview(id: string, next: Preview) {
  if (!id) return;
  const prev = previews.get(id) ?? {};
  if (next.videoUrl && prev.videoUrl && prev.videoUrl !== next.videoUrl) URL.revokeObjectURL(prev.videoUrl);
  previews.set(id, { ...prev, ...next });
  if (previews.size > MAX) {
    const oldest = previews.keys().next().value as string | undefined;
    if (oldest) {
      const stale = previews.get(oldest);
      if (stale?.videoUrl) URL.revokeObjectURL(stale.videoUrl);
      previews.delete(oldest);
    }
  }
}

export function readYappingPreview(id: string | undefined): Preview | undefined {
  return id ? previews.get(id) : undefined;
}

export function clearYappingPreviewCache() {
  for (const preview of previews.values()) if (preview.videoUrl) URL.revokeObjectURL(preview.videoUrl);
  previews.clear();
}
