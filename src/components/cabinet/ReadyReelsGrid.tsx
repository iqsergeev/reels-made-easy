import { useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";
import { saveCalendarReelCaption } from "@/lib/calendar-caption.functions";
import type { ConnectedNetworks, PublishNetwork } from "@/lib/publish-targets";
import type { InstagramMusicApi, MusicChoice } from "@/lib/instagram-music";
import type { InstagramReelsSetting } from "@/lib/instagram-trial";
import type { ProfileTarget } from "@/lib/profile-sections";
import { isPublishedReel, olderPageCount, sliceOlderPage, splitRecentAndOlder } from "@/lib/ready-archive";
import { CalendarReelCard, type CalendarDeleteResult } from "./CalendarReelCard";

/** Сетка «Роликов с заголовками»: свежие в слайдере, старше двух дней - в одном блоке с страницами по 5. */
export function ReadyReelsGrid({
  items,
  className,
  nowMs,
  captionPersistable = true,
  rewardPersistable = true,
  tone = "ty",
  onCaptionSaved,
  onDelete,
  connected,
  onPublish,
  onOpenProfile,
  music,
  hideRecent = false,
}: {
  items: CabinetCalendarItem[];
  /** Без ленты «Свежие ролики» (в «Цехе» её нет: готовые ролики смотрят в «Моём контенте»). */
  hideRecent?: boolean;
  className?: string;
  nowMs?: number;
  captionPersistable?: boolean;
  rewardPersistable?: boolean;
  tone?: "ty" | "vy";
  onCaptionSaved?: (p: { id: string; caption: string; codeWord: string; reward: string }) => void;
  onDelete?: (id: string) => Promise<CalendarDeleteResult>;
  connected?: ConnectedNetworks;
  onPublish?: (p: {
    id: string;
    batchId: string;
    platforms: PublishNetwork[];
    /** Конкретные аккаунты (несколько аккаунтов одной сети). */
    accountIds?: string[];
    mode: "now" | "schedule";
    music?: MusicChoice;
    reels?: InstagramReelsSetting;
  }) => Promise<{ ok: true } | { ok: false; error: string }>;
  onOpenProfile?: (section: ProfileTarget) => void;
  music?: InstagramMusicApi;
}) {
  const t = useT();
  const saveCaption = useServerFn(saveCalendarReelCaption);
  const now = nowMs ?? Date.now();
  const visible = useMemo(
    () => items.filter((item) => item.url && !isPublishedReel(item)),
    [items],
  );
  const split = useMemo(() => splitRecentAndOlder(visible, new Date(now)), [visible, now]);
  const recent = hideRecent ? [] : split.recent;
  const older = split.older;
  const [olderOpen, setOlderOpen] = useState(false);
  const [olderPage, setOlderPage] = useState(1);
  const pages = olderPageCount(older.length);
  const safePage = pages ? Math.min(Math.max(1, olderPage), pages) : 1;
  const olderSlice = sliceOlderPage(older, safePage);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(true);
  const swipeStart = useRef<number | null>(null);

  const syncScroll = () => {
    const el = scrollerRef.current;
    if (!el) return;
    setCanPrev(el.scrollLeft > 2);
    setCanNext(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
  };

  const scrollRecent = (dir: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(el.clientWidth * 0.8, 160), behavior: "smooth" });
  };

  if (!visible.length || (!recent.length && !older.length)) return null;

  const card = (item: CabinetCalendarItem) => (
    <CalendarReelCard
      item={item}
      nowMs={now}
      layout="tile"
      captionPersistable={captionPersistable}
      rewardPersistable={rewardPersistable}
      tone={tone}
      {...(onCaptionSaved ? { onSaved: onCaptionSaved } : {})}
      {...(onDelete ? { onDelete } : {})}
      {...(connected ? { connected } : {})}
      {...(onPublish ? { onPublish } : {})}
      {...(music ? { music } : {})}
      {...(onOpenProfile ? { onOpenProfile } : {})}
      onSave={async ({ id, caption, codeWord, reward }) => {
        const res = await saveCaption({ data: { outputId: id, caption, codeWord, reward } });
        if (!res.ok) return { ok: false as const, error: res.error };
        return res;
      }}
    />
  );

  const goOlder = (next: number) => {
    if (!pages) return;
    setOlderPage(Math.min(Math.max(1, next), pages));
  };

  return (
    <div className={cn("mt-6", className)}>
      {recent.length > 0 && (
        <div className="min-w-0">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[13px] text-muted-foreground">{t.gallery.recentSlider}</p>
            {recent.length > 1 && (
              <div className="hidden items-center gap-1 md:flex">
                <button
                  type="button"
                  className="inline-flex size-8 items-center justify-center rounded-full border border-border bg-card text-foreground disabled:opacity-40"
                  disabled={!canPrev}
                  onClick={() => scrollRecent(-1)}
                  aria-label={t.gallery.sliderPrev}
                >
                  <ChevronLeft className="size-4" />
                </button>
                <button
                  type="button"
                  className="inline-flex size-8 items-center justify-center rounded-full border border-border bg-card text-foreground disabled:opacity-40"
                  disabled={!canNext}
                  onClick={() => scrollRecent(1)}
                  aria-label={t.gallery.sliderNext}
                >
                  <ChevronRight className="size-4" />
                </button>
              </div>
            )}
          </div>
          <div
            ref={scrollerRef}
            onScroll={syncScroll}
            aria-label={t.gallery.recentSlider}
            className="mt-2 flex snap-x snap-mandatory gap-2 overflow-x-auto pb-1 sm:gap-3"
          >
            {recent.map((item) => (
              <div
                key={item.id}
                className="min-w-0 shrink-0 snap-start basis-[85%] sm:basis-[48%] lg:basis-[32%] xl:basis-[24%]"
              >
                {card(item)}
              </div>
            ))}
          </div>
        </div>
      )}

      {older.length > 0 && (
        <div className={cn(recent.length > 0 && "mt-5")}>
          <button
            type="button"
            aria-expanded={olderOpen}
            onClick={() => {
              setOlderOpen((open) => !open);
              setOlderPage(1);
            }}
            className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 text-left text-sm font-semibold"
          >
            {t.gallery.olderToggle(older.length)}
          </button>
          {olderOpen && (
            <div
              className="mt-3"
              onTouchStart={(e) => {
                swipeStart.current = e.changedTouches[0]?.clientX ?? null;
              }}
              onTouchEnd={(e) => {
                const start = swipeStart.current;
                swipeStart.current = null;
                if (start == null || pages <= 1) return;
                const dx = (e.changedTouches[0]?.clientX ?? start) - start;
                if (dx <= -40) goOlder(safePage + 1);
                else if (dx >= 40) goOlder(safePage - 1);
              }}
            >
              <ul
                aria-label={t.gallery.olderToggle(older.length)}
                className="grid grid-cols-2 gap-2 sm:gap-3 md:grid-cols-4 xl:grid-cols-5"
              >
                {olderSlice.map((item) => (
                  <li key={item.id} className="min-w-0">
                    {card(item)}
                  </li>
                ))}
              </ul>
              {pages > 0 && (
                <div className="mt-3 flex flex-wrap items-center justify-center gap-3 text-[13px] text-muted-foreground">
                  <button
                    type="button"
                    className="min-h-9 cursor-pointer rounded-full border border-border px-3 font-semibold text-foreground disabled:opacity-40"
                    disabled={safePage <= 1}
                    onClick={() => goOlder(safePage - 1)}
                  >
                    {t.gallery.olderPrev}
                  </button>
                  <span aria-live="polite">{t.gallery.olderPage(safePage, pages, older.length)}</span>
                  <button
                    type="button"
                    className="min-h-9 cursor-pointer rounded-full border border-border px-3 font-semibold text-foreground disabled:opacity-40"
                    disabled={safePage >= pages}
                    onClick={() => goOlder(safePage + 1)}
                  >
                    {t.gallery.olderNext}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
