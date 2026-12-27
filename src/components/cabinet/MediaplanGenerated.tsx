import { useEffect, useMemo, useState } from "react";
import { MediaplanCarouselPreview } from "./MediaplanCarouselPreview";
import { Film, Image as ImageIcon, Images, RefreshCw, Send, UserRound } from "lucide-react";
import { listGeneratedContent, type GeneratedItem } from "@/lib/content.functions";
import { readGeneratedCache } from "@/lib/generated-cache";
import { formatPlanLabel, generatedPlannedAt, mskDateKey } from "@/lib/mediaplan-send";
import { parseDoc } from "@/lib/carousel";
import { carouselPublishStatusLabel, readCarouselPublishMeta } from "@/lib/carousel-publish";
import { CarouselPublishDialog } from "./CarouselPublishDialog";

const COPY = {
  ru: {
    title: "Картинки, карусели и видео в плане",
    day: "Картинки, карусели и видео на этот день",
    publishNow: "Опубликовать",
    retry: "Повторить",
    details: "Статус",
  },
  en: {
    title: "Images, carousels and videos in the plan",
    day: "Images, carousels and videos for this day",
    publishNow: "Publish",
    retry: "Retry",
    details: "Status",
  },
} as const;

type Planned = { item: GeneratedItem; at: string };

/**
 * Готовый контент, отправленный в медиаплан из «Моего контента» (params.mediaplan_at).
 * Без даты - ближайшие слоты; с датой - только этот день по Москве.
 * Для каруселей показывает статус автопубликации и даёт опубликовать или повторить прямо из плана.
 */
export function MediaplanGenerated({
  locale,
  nowMs,
  day,
  onOpenDay,
  initialItems,
}: {
  locale: string;
  nowMs: number;
  day?: string | undefined;
  onOpenDay?: ((day: string) => void) | undefined;
  initialItems?: GeneratedItem[] | undefined;
}) {
  const [items, setItems] = useState<GeneratedItem[]>(() => initialItems ?? readGeneratedCache() ?? []);
  const [publishItem, setPublishItem] = useState<GeneratedItem | null>(null);

  useEffect(() => {
    if (initialItems) {
      setItems(initialItems);
      return;
    }
    let alive = true;
    listGeneratedContent()
      .then((res) => {
        if (alive && res?.ok) setItems(res.items);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [initialItems]);

  const planned = useMemo<Planned[]>(() => {
    const list: Planned[] = [];
    for (const g of items) {
      if (g.hidden) continue;
      const at = generatedPlannedAt(g.params);
      if (!at) continue;
      const key = mskDateKey(Date.parse(at));
      if (day ? key !== day : Date.parse(at) < nowMs - 3600_000) continue;
      list.push({ item: g, at });
    }
    return list.sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).slice(0, 24);
  }, [items, day, nowMs]);

  if (!planned.length) return null;
  const c = COPY[locale.startsWith("en") ? "en" : "ru"];
  const publishDoc = publishItem ? parseDoc(publishItem.params["carousel"]) : null;

  return (
    <section className="mt-5 min-w-0" data-testid="mediaplan-generated">
      <h3 className="text-[13px] font-semibold uppercase tracking-wide text-muted-foreground">{day ? c.day : c.title}</h3>
      <ul className="mt-2 flex min-w-0 gap-3 overflow-x-auto pb-1">
        {planned.map(({ item: g, at }) => {
          const Icon = g.kind === "image" ? ImageIcon : g.kind === "carousel" ? Images : g.kind === "avatar" ? UserRound : Film;
          const doc = g.kind === "carousel" ? parseDoc(g.params["carousel"]) : null;
          const title = doc?.slides[0]?.title || g.prompt;
          const pubMeta = doc ? readCarouselPublishMeta(g.params) : null;
          const statusLabel = pubMeta
            ? pubMeta.status === "failed"
              ? (locale.startsWith("en") ? "Error" : "Ошибка")
              : carouselPublishStatusLabel(pubMeta.status === "none" ? "scheduled" : pubMeta.status, locale)
            : null;
          const actionLabel =
            pubMeta?.status === "failed"
              ? c.retry
              : pubMeta?.status === "published" || pubMeta?.status === "publishing"
                ? c.details
                : c.publishNow;

          return (
            <li key={g.id} className="w-[128px] shrink-0">
              <button
                type="button"
                onClick={() => onOpenDay?.(mskDateKey(Date.parse(at)))}
                className="block w-full cursor-pointer text-left"
                data-testid="mediaplan-generated-item"
              >
                <span className="relative block aspect-[9/16] w-full overflow-hidden rounded-xl border border-border bg-muted">
                  <GeneratedPreview item={g} Icon={Icon} locale={locale} />
                  {statusLabel ? (
                    <span
                      className="absolute left-1.5 right-1.5 top-1.5 truncate rounded-full bg-black/75 px-2 py-0.5 text-center text-[10px] font-semibold text-white"
                      data-testid="mediaplan-carousel-status"
                    >
                      {statusLabel}
                    </span>
                  ) : null}
                  <span className="absolute bottom-1.5 left-1.5 right-1.5 truncate rounded-full bg-black/65 px-2 py-0.5 text-center text-[10px] font-semibold text-white backdrop-blur-sm">
                    {formatPlanLabel(at, locale)}
                  </span>
                </span>
                <span className="mt-1 block truncate text-[12px] text-foreground">{title}</span>
              </button>
              {doc ? (
                <button
                  type="button"
                  onClick={() => setPublishItem(g)}
                  data-testid="mediaplan-carousel-publish"
                  className="mt-1.5 inline-flex h-7 w-full cursor-pointer items-center justify-center gap-1 rounded-full border border-border bg-card px-2 text-[11px] font-semibold text-foreground transition-colors hover:bg-muted"
                >
                  {pubMeta?.status === "failed" ? (
                    <RefreshCw className="size-3 shrink-0" aria-hidden="true" />
                  ) : (
                    <Send className="size-3 shrink-0" aria-hidden="true" />
                  )}
                  <span className="truncate">{actionLabel}</span>
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>

      {publishItem && publishDoc ? (
        <CarouselPublishDialog
          open={true}
          contentId={publishItem.id}
          doc={publishDoc}
          params={publishItem.params}
          locale={locale}
          onClose={() => setPublishItem(null)}
          onPublished={(nextParams) => {
            const updated: GeneratedItem = { ...publishItem, params: nextParams as GeneratedItem["params"] };
            setItems((list) => list.map((item) => (item.id === updated.id ? updated : item)));
            setPublishItem(updated);
          }}
        />
      ) : null}
    </section>
  );
}

type PreviewIcon = typeof Film;

/** Превью карточки плана: картинка - <img>, видео - JPEG-постер первого кадра (Safari не рисует кадр голого <video>), при ошибке - <video> с poster и #t=0.1, иначе иконка. */
export function GeneratedPreview({
  item: g,
  Icon,
  locale,
  compact,
}: {
  item: GeneratedItem;
  Icon: PreviewIcon;
  locale?: string;
  compact?: boolean;
}) {
  const [failed, setFailed] = useState<"none" | "poster" | "all">("none");
  const icon = (
    <Icon className="absolute left-1/2 top-1/2 size-6 -translate-x-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
  );
  if (g.kind === "carousel")
    return <MediaplanCarouselPreview item={g} locale={locale ?? "ru"} compact={compact ?? false} />;
  if (failed === "all") return icon;
  const isVideo = g.kind === "video" || g.kind === "avatar";
  if (!isVideo) {
    const imgSrc = g.posterUrl && failed === "none" ? g.posterUrl : g.url;
    return imgSrc ? (
      <img
        src={imgSrc}
        alt=""
        loading="lazy"
        decoding="async"
        onError={() => setFailed(g.posterUrl && failed === "none" && g.url ? "poster" : "all")}
        className="size-full object-cover"
        data-testid="mediaplan-generated-preview"
      />
    ) : icon;
  }
  if (g.posterUrl && failed === "none") {
    return (
      <img src={g.posterUrl} alt="" loading="lazy" decoding="async" onError={() => setFailed(g.url ? "poster" : "all")} className="size-full object-cover" data-testid="mediaplan-generated-preview" />
    );
  }
  if (!g.url) return icon;
  const src = g.url.includes("#") ? g.url : `${g.url}#t=0.1`;
  return (
    <video
      src={src}
      poster={failed === "none" ? (g.posterUrl ?? undefined) : undefined}
      muted
      playsInline
      preload="metadata"
      onError={() => setFailed("all")}
      className="size-full object-cover"
      data-testid="mediaplan-generated-preview"
    />
  );
}

