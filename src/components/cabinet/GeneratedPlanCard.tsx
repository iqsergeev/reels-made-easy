import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Download, Film, Image as ImageIcon, Images, RefreshCw, Send, Trash2, UserRound } from "lucide-react";
import type { GeneratedItem } from "@/lib/content.functions";
import type { MediaplanCalendarItem } from "@/lib/mediaplan-generated-item";
import { GeneratedPreview } from "./MediaplanGenerated";
import { CarouselPublishDialog } from "./CarouselPublishDialog";
import { parseDoc } from "@/lib/carousel";
import { carouselPublishStatusLabel, readCarouselPublishMeta } from "@/lib/carousel-publish";
import { formatSlotTime } from "@/lib/calendar-slots";
import { planStatus } from "@/lib/mediaplan";
import { saveGeneratedReelCaption } from "@/lib/generated-caption.functions";
import { GENERATED_CAPTION_MAX, generatedCaption, isGeneratedReelKind } from "@/lib/generated-caption";

const COPY = {
  ru: {
    video: "Видео",
    image: "Картинка",
    carousel: "Карусель",
    avatar: "Аватар",
    msk: "мск",
    planned: "В плане",
    published: "Вышло",
    failed: "Ошибка",
    missed: "Время прошло",
    remove: "Убрать из плана",
    removing: "Убираем...",
    download: "Открыть",
    publishNow: "Опубликовать",
    retry: "Повторить",
    details: "Статус",
    caption: "Описание",
    captionEmpty: "Описания пока нет",
    captionEdit: "Изменить описание",
    captionAdd: "Добавить описание",
    captionSave: "Сохранить",
    captionSaving: "Сохраняем...",
    captionCancel: "Отмена",
    captionSaved: "Описание сохранено",
    captionError: "Не получилось сохранить описание. Попробуй ещё раз.",
  },
  en: {
    video: "Video",
    image: "Image",
    carousel: "Carousel",
    avatar: "Avatar",
    msk: "MSK",
    planned: "Planned",
    published: "Published",
    failed: "Error",
    missed: "Past due",
    remove: "Remove from plan",
    removing: "Removing...",
    download: "Open",
    publishNow: "Publish",
    retry: "Retry",
    details: "Status",
    caption: "Caption",
    captionEmpty: "No caption yet",
    captionEdit: "Edit caption",
    captionAdd: "Add caption",
    captionSave: "Save",
    captionSaving: "Saving...",
    captionCancel: "Cancel",
    captionSaved: "Caption saved",
    captionError: "Could not save the caption. Try again.",
  },
} as const;

export function generatedKindIcon(kind: GeneratedItem["kind"]) {
  return kind === "image" ? ImageIcon : kind === "carousel" ? Images : kind === "avatar" ? UserRound : Film;
}

export function GeneratedPlanCard({
  item,
  locale,
  nowMs,
  onRemoveFromPlan,
  onUpdated,
}: {
  item: MediaplanCalendarItem;
  locale: string;
  nowMs: number;
  onRemoveFromPlan?: (g: GeneratedItem) => Promise<void>;
  onUpdated?: (updated: GeneratedItem) => void;
}) {
  const g = item.generated;
  const [removing, setRemoving] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const saveCaption = useServerFn(saveGeneratedReelCaption);
  const storedCaption = g ? generatedCaption(g.params) : null;
  const [captionOpen, setCaptionOpen] = useState(false);
  const [captionDraft, setCaptionDraft] = useState(storedCaption ?? "");
  const [captionBusy, setCaptionBusy] = useState(false);
  const [captionNotice, setCaptionNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  useEffect(() => {
    if (!captionOpen) setCaptionDraft(storedCaption ?? "");
  }, [storedCaption, captionOpen]);

  if (!g) return null;

  const c = COPY[locale.startsWith("en") ? "en" : "ru"];
  const Icon = generatedKindIcon(g.kind);
  const kindLabel =
    g.kind === "image" ? c.image : g.kind === "carousel" ? c.carousel : g.kind === "avatar" ? c.avatar : c.video;
  const doc = g.kind === "carousel" ? parseDoc(g.params["carousel"]) : null;
  const pubMeta = doc ? readCarouselPublishMeta(g.params) : null;
  const st = planStatus(item, nowMs);

  const statusText = pubMeta
    ? pubMeta.status === "failed"
      ? c.failed
      : carouselPublishStatusLabel(pubMeta.status === "none" ? "scheduled" : pubMeta.status, locale)
    : st === "published"
      ? c.published
      : st === "failed"
        ? c.failed
        : st === "missed"
          ? c.missed
          : c.planned;

  const actionLabel =
    pubMeta?.status === "failed"
      ? c.retry
      : pubMeta?.status === "published" || pubMeta?.status === "publishing"
        ? c.details
        : c.publishNow;

  const time = formatSlotTime(item.scheduledFor, locale);
  const isAiReel = isGeneratedReelKind(g.kind);
  const captionLocked = pubMeta?.status === "published" || st === "published";

  async function handleSaveCaption() {
    if (captionBusy) return;
    setCaptionBusy(true);
    setCaptionNotice(null);
    try {
      const res = await saveCaption({ data: { id: g!.id, caption: captionDraft } });
      if (!res.ok) {
        setCaptionNotice({ kind: "error", text: c.captionError });
        return;
      }
      const nextParams = { ...(g!.params as Record<string, unknown>) };
      if (res.caption) nextParams["publish_caption"] = res.caption;
      else delete nextParams["publish_caption"];
      onUpdated?.({ ...g!, params: nextParams as GeneratedItem["params"] });
      setCaptionOpen(false);
      setCaptionNotice({ kind: "ok", text: c.captionSaved });
    } catch {
      setCaptionNotice({ kind: "error", text: c.captionError });
    } finally {
      setCaptionBusy(false);
    }
  }

  async function handleRemove() {
    if (!onRemoveFromPlan || !g || removing) return;
    setRemoving(true);
    try {
      await onRemoveFromPlan(g);
    } finally {
      setRemoving(false);
    }
  }

  return (
    <article
      className="flex min-w-0 gap-3 rounded-2xl border border-border bg-card p-3"
      data-testid="mediaplan-generated-card"
    >
      <div className="relative aspect-[9/16] w-[92px] shrink-0 overflow-hidden rounded-xl border border-border bg-black sm:w-[104px]">
        <GeneratedPreview item={g} Icon={Icon} locale={locale} />
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-2 py-0.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[14px] font-bold tabular-nums text-foreground">
            {time} {c.msk}
          </span>
          <span className="inline-flex items-center rounded-full border border-border bg-[var(--pill)] px-2 py-0.5 text-[10px] font-semibold text-foreground">
            {kindLabel}
          </span>
          <span
            className={
              st === "planned" || st === "queued"
                ? "inline-flex items-center rounded-full bg-foreground px-2 py-0.5 text-[10px] font-semibold text-background"
                : st === "failed"
                  ? "inline-flex items-center rounded-full border border-destructive/40 bg-destructive/15 px-2 py-0.5 text-[10px] font-semibold text-destructive"
                  : "inline-flex items-center rounded-full border border-border bg-[var(--pill)] px-2 py-0.5 text-[10px] font-semibold text-foreground"
            }
            data-testid="mediaplan-generated-card-status"
          >
            {statusText}
          </span>
        </div>

        <p className="line-clamp-3 text-[13px] leading-snug text-foreground">
          {item.hook || kindLabel}
        </p>

        {isAiReel ? (
          <div className="min-w-0" data-testid="mediaplan-generated-caption">
            <div className="text-[11px] font-semibold text-muted-foreground">{c.caption}</div>
            {captionOpen ? (
              <div className="mt-1 flex flex-col gap-2">
                <textarea
                  value={captionDraft}
                  maxLength={GENERATED_CAPTION_MAX}
                  rows={4}
                  disabled={captionBusy}
                  aria-label={c.caption}
                  data-testid="mediaplan-generated-caption-input"
                  onChange={(e) => setCaptionDraft(e.target.value.slice(0, GENERATED_CAPTION_MAX))}
                  className="min-h-[96px] w-full resize-y rounded-xl border border-border bg-background px-3 py-2 text-[13px] text-foreground outline-none focus:border-foreground/40"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={captionBusy}
                    onClick={() => void handleSaveCaption()}
                    data-testid="mediaplan-generated-caption-save"
                    className="inline-flex h-8 cursor-pointer items-center rounded-full bg-foreground px-3 text-[12px] font-semibold text-background disabled:opacity-50"
                  >
                    {captionBusy ? c.captionSaving : c.captionSave}
                  </button>
                  <button
                    type="button"
                    disabled={captionBusy}
                    onClick={() => {
                      setCaptionOpen(false);
                      setCaptionDraft(storedCaption ?? "");
                      setCaptionNotice(null);
                    }}
                    className="inline-flex h-8 cursor-pointer items-center rounded-full border border-border bg-background px-3 text-[12px] font-medium text-foreground hover:bg-muted disabled:opacity-50"
                  >
                    {c.captionCancel}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <p
                  className={
                    storedCaption
                      ? "mt-0.5 line-clamp-3 whitespace-pre-line break-words text-[12px] leading-snug text-muted-foreground [overflow-wrap:anywhere]"
                      : "mt-0.5 text-[12px] leading-snug text-muted-foreground"
                  }
                  data-testid="mediaplan-generated-caption-text"
                >
                  {storedCaption ?? c.captionEmpty}
                </p>
                {!captionLocked ? (
                  <button
                    type="button"
                    onClick={() => {
                      setCaptionDraft(storedCaption ?? "");
                      setCaptionOpen(true);
                      setCaptionNotice(null);
                    }}
                    data-testid="mediaplan-generated-caption-edit"
                    className="mt-1 cursor-pointer text-[12px] font-semibold text-foreground underline underline-offset-2"
                  >
                    {storedCaption ? c.captionEdit : c.captionAdd}
                  </button>
                ) : null}
              </>
            )}
            {captionNotice ? (
              <p role="status" className="mt-1 text-[12px] text-muted-foreground">
                {captionNotice.text}
              </p>
            ) : null}
          </div>
        ) : null}

        <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
          {doc ? (
            <button
              type="button"
              onClick={() => setPublishOpen(true)}
              data-testid="mediaplan-carousel-publish"
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-[var(--pill)] px-3 text-[12px] font-semibold text-foreground transition-colors hover:bg-muted"
            >
              {pubMeta?.status === "failed" ? (
                <RefreshCw className="size-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Send className="size-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>{actionLabel}</span>
            </button>
          ) : null}

          {g.url && g.kind !== "carousel" ? (
            <a
              href={g.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-background px-3 text-[12px] font-medium text-foreground transition-colors hover:bg-muted"
            >
              <Download className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{c.download}</span>
            </a>
          ) : null}

          {onRemoveFromPlan && st !== "published" ? (
            <button
              type="button"
              disabled={removing}
              onClick={() => void handleRemove()}
              data-testid="mediaplan-generated-remove"
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-background px-3 text-[12px] font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
            >
              <Trash2 className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{removing ? c.removing : c.remove}</span>
            </button>
          ) : null}
        </div>
      </div>

      {publishOpen && doc ? (
        <CarouselPublishDialog
          open={true}
          contentId={g.id}
          doc={doc}
          params={g.params}
          locale={locale}
          onClose={() => setPublishOpen(false)}
          onPublished={(nextParams) => {
            const updated: GeneratedItem = { ...g, params: nextParams as GeneratedItem["params"] };
            onUpdated?.(updated);
          }}
        />
      ) : null}
    </article>
  );
}
