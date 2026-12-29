import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { listStoryVideos } from "@/lib/story-video.functions";
import { StoryVideoFlow } from "./StoryVideoFlow";

const LABEL: Record<string, string> = {
  draft: "Черновик",
  voicing: "Собирается",
  queued: "Собирается",
  processing: "Собирается",
  ready: "Готов",
  failed: "Нужен повтор",
};

export function SavedStoryVideos() {
  const list = useServerFn(listStoryVideos);
  const [items, setItems] = useState<{ id: string; status: string; title: string }[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void list()
      .then((r) => {
        if (alive) setItems(r.items);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [list]);
  if (!items.length) return null;
  return (
    <div className="min-w-0 space-y-2" data-testid="saved-story-videos">
      <p className="text-xs font-medium text-foreground">Сюжетные ролики: {items.length}</p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {items.map((it) => (
          <button
            key={it.id}
            type="button"
            onClick={() => setOpen(open === it.id ? null : it.id)}
            data-testid={"saved-story-" + it.id}
            className="flex min-w-0 cursor-pointer items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2 text-left hover:border-foreground/40"
          >
            <span className="truncate text-xs text-foreground">{it.title}</span>
            <span className="shrink-0 rounded-full bg-[var(--pill)] px-2 py-0.5 text-[10px] text-foreground">
              {LABEL[it.status] ?? "Черновик"}
            </span>
          </button>
        ))}
      </div>
      {open && <StoryVideoFlow key={open} request="" projectId={open} />}
    </div>
  );
}
