/**
 * MCP list_library: весь «Мой контент» пользователя - генерации (видео, изображения, карусели)
 * плюс готовые ролики из сборок, как их считает раздел «Мой контент» в кабинете.
 * Скрытые генерации не отдаём (в кабинете они лежат во вкладке «Скрытые»).
 */

export type LibraryType = "all" | "video" | "image" | "carousel";

export type LibraryEntry = {
  id: string;
  type: "video" | "image" | "carousel";
  source: "generation" | "reel";
  createdAt: string | null;
  [key: string]: unknown;
};

export type GeneratedRow = {
  id: string;
  kind: string;
  model: string;
  prompt: string;
  status: string;
  aspect: string | null;
  file_path: string | null;
  hidden?: boolean | null;
  created_at: string;
};

export function generatedType(kind: string): "video" | "image" | "carousel" {
  if (kind === "carousel") return "carousel";
  if (kind === "video" || kind === "avatar") return "video";
  return "image";
}

const STATUS_RU: Record<string, string> = {
  queued: "в очереди",
  processing: "создаётся",
  ready: "готово",
  failed: "не получилось",
};

export function generatedEntry(r: GeneratedRow, url: string | null): LibraryEntry {
  return {
    id: r.id,
    type: generatedType(r.kind),
    source: "generation",
    prompt: r.prompt,
    status: STATUS_RU[r.status] ?? r.status,
    aspect: r.aspect,
    url: r.status === "ready" ? url : null,
    createdAt: r.created_at ?? null,
  };
}

export function reelEntry(r: Record<string, unknown> & { id: string; createdAt?: string | null }): LibraryEntry {
  return { ...r, type: "video", source: "reel", createdAt: r.createdAt ?? null };
}

const time = (s: string | null) => (s ? Date.parse(s) || 0 : 0);

/** Счётчики как в кабинете: видео = видео и аватары из генераций + готовые ролики. */
export function libraryCounts(all: LibraryEntry[]) {
  return {
    all: all.length,
    video: all.filter((e) => e.type === "video").length,
    image: all.filter((e) => e.type === "image").length,
    carousel: all.filter((e) => e.type === "carousel").length,
  };
}

export function libraryPage(
  all: LibraryEntry[],
  opts: { type: LibraryType; limit: number; offset: number },
) {
  const sorted = [...all].sort((a, b) => time(b.createdAt) - time(a.createdAt));
  const filtered = opts.type === "all" ? sorted : sorted.filter((e) => e.type === opts.type);
  const items = filtered.slice(opts.offset, opts.offset + opts.limit);
  const next = opts.offset + items.length;
  return {
    counts: libraryCounts(sorted),
    total: filtered.length,
    offset: opts.offset,
    shown: items.length,
    nextOffset: next < filtered.length ? next : null,
    items,
  };
}
