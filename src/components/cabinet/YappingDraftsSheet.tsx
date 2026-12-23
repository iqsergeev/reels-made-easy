import { Check, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { YappingDraft } from "@/lib/yapping-drafts";

const copy = {
  ru: {
    title: "Черновики яппинга",
    empty: "Сохранённых черновиков пока нет. Сохрани сценарий в чате OKI - он появится здесь.",
    recorded: "Записан",
    draft: "Не записан",
    open: "Открыть в суфлёре",
    close: "Закрыть черновики",
    remove: "Удалить черновик",
    sec: "сек",
  },
  en: {
    title: "Yapping drafts",
    empty: "No saved drafts yet. Save a script in OKI chat and it will appear here.",
    recorded: "Recorded",
    draft: "Not recorded",
    open: "Open in teleprompter",
    close: "Close drafts",
    remove: "Delete draft",
    sec: "sec",
  },
} as const;

export function YappingDraftsSheet({
  lang,
  drafts,
  selectedId,
  loading = false,
  onSelect,
  onOpenSelected,
  onDelete,
  onClose,
}: {
  lang: "ru" | "en";
  drafts: YappingDraft[];
  selectedId: string | null;
  loading?: boolean;
  onSelect: (draft: YappingDraft) => void;
  onOpenSelected: (draft: YappingDraft) => void;
  onDelete?: (draftId: string) => void;
  onClose: () => void;
}) {
  const t = copy[lang];
  const selected = drafts.find((d) => d.id === selectedId) ?? drafts[0] ?? null;

  return (
    <div
      className="grid gap-3 rounded-2xl border border-border bg-card p-3.5 sm:p-4"
      data-testid="yapping-drafts-sheet"
      role="region"
      aria-label={t.title}
    >
      <div className="mx-auto h-1 w-9 rounded-full bg-border" aria-hidden="true" />
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <h3 className="truncate text-sm font-semibold text-foreground" data-testid="yapping-drafts-sheet-title">
            {t.title}
          </h3>
          <span className="text-xs tabular-nums text-muted-foreground">{drafts.length}</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t.close}
          className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full border border-border text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="size-3.5" aria-hidden="true" />
        </button>
      </div>

      {loading && drafts.length === 0 ? (
        <p className="py-4 text-center text-xs text-muted-foreground">
          {lang === "en" ? "Loading drafts..." : "Загружаю черновики..."}
        </p>
      ) : drafts.length === 0 ? (
        <p className="py-4 text-center text-xs leading-relaxed text-muted-foreground" data-testid="yapping-drafts-empty">
          {t.empty}
        </p>
      ) : (
        <div className="grid max-h-[260px] gap-2 overflow-y-auto overscroll-contain pr-0.5">
          {drafts.map((draft) => {
            const isSelected = selected?.id === draft.id;
            const isRecorded = draft.status === "recorded";
            return (
              <div
                key={draft.id}
                role="button"
                tabIndex={0}
                data-testid={`yapping-draft-item-${draft.id}`}
                onClick={() => onSelect(draft)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelect(draft);
                  }
                }}
                className={cn(
                  "grid cursor-pointer gap-1.5 rounded-xl border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isSelected
                    ? "border-foreground/70 bg-[var(--pill)]"
                    : "border-border bg-background/60 hover:border-foreground/30",
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="line-clamp-2 text-xs font-semibold leading-snug text-foreground">{draft.title}</p>
                  {onDelete && (
                    <button
                      type="button"
                      aria-label={t.remove}
                      data-testid={`yapping-draft-delete-${draft.id}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDelete(draft.id);
                      }}
                      className="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground tabular-nums">
                    <span className="rounded-md border border-border px-1.5 py-0.5 font-medium text-foreground">
                      {draft.aspectRatio}
                    </span>
                    <span>·</span>
                    <span>~{draft.durationSec} {t.sec}</span>
                  </div>
                  <span
                    data-testid={`yapping-draft-status-${draft.id}`}
                    className={cn(
                      "inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium",
                      isRecorded
                        ? "border-foreground/35 bg-[var(--pill)] text-foreground"
                        : "border-border bg-transparent text-muted-foreground",
                    )}
                  >
                    {isRecorded && <Check className="size-3" aria-hidden="true" />}
                    {isRecorded ? t.recorded : t.draft}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {selected && (
        <button
          type="button"
          data-testid="yapping-drafts-open-btn"
          onClick={() => onOpenSelected(selected)}
          className="inline-flex h-10 w-full cursor-pointer items-center justify-center whitespace-nowrap rounded-xl bg-foreground px-4 text-sm font-semibold text-background transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t.open}
        </button>
      )}
    </div>
  );
}
