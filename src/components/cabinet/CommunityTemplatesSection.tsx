import { memo, useCallback, useEffect, useRef, useState } from "react";
import { Check, Loader2, Lock, Play, Repeat2, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { resolveBrowserVideoUrl } from "@/integrations/supabase/browser-url";
import { cn } from "@/lib/utils";
import { useTemplateRotation } from "@/lib/template-rotation";
import {
  formatRemixCount,
  toCommunityPromptTemplate,
  type CommunityVideoTemplate,
} from "@/lib/community-templates";
import {
  listCommunityTemplates,
  moderateCommunityTemplate,
} from "@/lib/community-templates.functions";
import type { PromptTemplate } from "@/lib/prompt-templates";

const CommunityTemplateCard = memo(function CommunityTemplateCard({
  tpl,
  lang,
  locked,
  onPreview,
  onRemix,
  onLockedClick,
}: {
  tpl: CommunityVideoTemplate;
  lang: "ru" | "en";
  locked?: boolean;
  onPreview: (tpl: CommunityVideoTemplate) => void;
  onRemix: (tpl: CommunityVideoTemplate) => void;
  onLockedClick?: (() => void) | undefined;
}) {
  const en = lang === "en";
  const [hovered, setHovered] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  // <video> монтируется только пока карточка под курсором/в фокусе: десятки видео-элементов
  // в слайдере держат декодеры и тормозят прокрутку. Без постера оставляем видео как превью.
  const showVideo = Boolean(tpl.videoUrl) && (hovered || !tpl.posterUrl);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (hovered && tpl.videoUrl) {
      v.play().catch(() => undefined);
    } else {
      v.pause();
      try {
        v.currentTime = 0;
      } catch {
        /* ignore */
      }
    }
  }, [hovered, showVideo, tpl.videoUrl]);

  useEffect(() => {
    if (!hovered) return;
    const onVisibility = () => {
      if (document.hidden) setHovered(false);
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [hovered]);

  return (
    <div
      className="group relative flex w-full min-w-0 flex-col overflow-hidden rounded-[20px] border border-border bg-card shadow-sm transition-[border-color,transform] [contain:layout_style_paint] hover:-translate-y-0.5 hover:border-foreground/40"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={() => setHovered(false)}
      data-testid={"community-template-card-" + tpl.id}
    >
      <button
        type="button"
        onClick={() => onPreview(tpl)}
        aria-label={tpl.title}
        className="relative aspect-[9/16] w-full cursor-pointer overflow-hidden bg-muted text-left"
      >
        {tpl.posterUrl ? (
          <img
            src={tpl.posterUrl}
            alt={tpl.title}
            loading="lazy"
            decoding="async"
            className="absolute inset-0 size-full object-cover"
          />
        ) : null}
        {showVideo && tpl.videoUrl ? (
          <video
            ref={videoRef}
            src={resolveBrowserVideoUrl(tpl.videoUrl)}
            poster={tpl.posterUrl ?? undefined}
            muted
            loop
            playsInline
            preload="none"
            className={cn(
              "absolute inset-0 size-full object-cover transition-opacity duration-200",
              hovered ? "opacity-100" : "opacity-0",
            )}
          />
        ) : null}

        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-black/25" />

        {tpl.remixCount > 0 ? (
          <span
            data-testid={"community-template-remix-count-" + tpl.id}
            className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/80 px-2 py-0.5 text-[10.5px] font-medium text-white"
          >
            <Repeat2 className="size-3" aria-hidden="true" />
            <span>{formatRemixCount(tpl.remixCount, lang)}</span>
          </span>
        ) : null}

        <span className="pointer-events-none absolute right-2 top-2 inline-flex size-7 items-center justify-center rounded-full bg-black/75 text-white/90">
          <Play className="size-3.5 fill-current" aria-hidden="true" />
        </span>

        <div className="absolute inset-x-0 bottom-0 p-2.5">
          <p className="line-clamp-2 text-[13px] font-semibold leading-snug text-white">
            {tpl.title}
          </p>
        </div>
      </button>

      <div className="border-t border-border/70 bg-card p-2">
        <button
          type="button"
          data-testid={"community-template-remix-" + tpl.id}
          onClick={() => (locked && onLockedClick ? onLockedClick() : onRemix(tpl))}
          className={cn(
            "inline-flex h-8 w-full min-w-0 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-foreground px-3 text-[12px] font-semibold text-background transition-opacity hover:opacity-90",
            locked && "opacity-75",
          )}
        >
          {locked ? <Lock className="size-3 shrink-0" aria-hidden="true" /> : <Repeat2 className="size-3.5 shrink-0" aria-hidden="true" />}
          <span className="truncate">{en ? "Remix" : "Ремикс"}</span>
        </button>
      </div>
    </div>
  );
});

function CommunityTemplatePreviewModal({
  tpl,
  lang,
  locked,
  onClose,
  onRemix,
  onLockedClick,
}: {
  tpl: CommunityVideoTemplate;
  lang: "ru" | "en";
  locked?: boolean;
  onClose: () => void;
  onRemix: (tpl: CommunityVideoTemplate) => void;
  onLockedClick?: (() => void) | undefined;
}) {
  const en = lang === "en";
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={tpl.title}
      data-testid="community-template-preview-modal"
      className="fixed inset-0 z-[130] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90dvh] w-full max-w-[440px] min-w-0 flex-col overflow-hidden rounded-[24px] border border-white/15 bg-neutral-950 text-white shadow-2xl">
        <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
          <div className="min-w-0">
            <h3 className="truncate text-[15px] font-semibold leading-tight text-white">{tpl.title}</h3>
            <p className="mt-0.5 text-[11.5px] text-white/60">
              {tpl.aspectRatio}
              {tpl.durationSec ? ` · ${tpl.durationSec}s` : ""}
              {tpl.remixCount > 0 ? ` · ${formatRemixCount(tpl.remixCount, lang)}` : ""}
            </p>
          </div>
          <button
            type="button"
            aria-label={en ? "Close" : "Закрыть"}
            onClick={onClose}
            className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          <div className="mx-auto aspect-[9/16] max-h-[48dvh] w-full max-w-[260px] overflow-hidden rounded-2xl bg-black">
            {tpl.videoUrl ? (
              <video
                src={resolveBrowserVideoUrl(tpl.videoUrl)}
                poster={tpl.posterUrl ?? undefined}
                controls
                preload="auto"
                playsInline
                autoPlay
                loop
                muted
                className="size-full object-cover"
              />
            ) : tpl.posterUrl ? (
              <img src={tpl.posterUrl} alt={tpl.title} className="size-full object-cover" />
            ) : null}
          </div>

          <div className="mt-3 rounded-xl border border-white/10 bg-white/5 p-3">
            <p className="text-[11px] font-medium uppercase tracking-wide text-white/50">
              {en ? "Template prompt" : "Промпт шаблона"}
            </p>
            <p className="mt-1 whitespace-pre-wrap text-[12.5px] leading-relaxed text-white/85">
              {tpl.prompt}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 border-t border-white/10 px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 cursor-pointer items-center justify-center rounded-full border border-white/15 px-4 text-[13px] font-semibold text-white/80 hover:bg-white/10"
          >
            {en ? "Close" : "Закрыть"}
          </button>
          <button
            type="button"
            data-testid="community-template-modal-remix"
            onClick={() => {
              onClose();
              if (locked && onLockedClick) onLockedClick();
              else onRemix(tpl);
            }}
            className="inline-flex h-10 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-white px-5 text-[13.5px] font-semibold text-neutral-950 hover:bg-white/90"
          >
            <Sparkles className="size-4" aria-hidden="true" />
            <span>{en ? "Remix this template" : "Сделать ремикс"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Секция «Шаблоны сообщества» в «Контент-заводе»:
 * горизонтальная витрина одобренных видео-шаблонов + панель модерации для админа.
 */
export function CommunityTemplatesSection({
  lang,
  admin = false,
  locked = false,
  onRemixTemplate,
  onRemixCommunity,
  onLockedClick,
  onPendingChange,
}: {
  /** Если задан - ремикс отдаёт исходный шаблон (подстановка в строку ввода «Моего контента»). */
  onRemixCommunity?: ((tpl: CommunityVideoTemplate) => void) | undefined;
  onPendingChange?: ((count: number) => void) | undefined;
  lang: "ru" | "en";
  admin?: boolean;
  locked?: boolean;
  onRemixTemplate?: ((template: PromptTemplate) => void) | undefined;
  onLockedClick?: (() => void) | undefined;
}) {
  const en = lang === "en";
  const [loadedTemplates, setTemplates] = useState<CommunityVideoTemplate[]>([]);
  // Каждый заход - новый порядок шаблонов сообщества, внутри захода порядок стабилен.
  const rotate = useTemplateRotation("community-templates");
  const templates = rotate(loadedTemplates);
  const [pending, setPending] = useState<CommunityVideoTemplate[]>([]);
  const [serverAdmin, setServerAdmin] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [moderatingId, setModeratingId] = useState<string | null>(null);
  const [preview, setPreview] = useState<CommunityVideoTemplate | null>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    listCommunityTemplates()
      .then((res) => {
        if (!alive || !res.ok) return;
        setTemplates(res.templates);
        setPending(res.pending);
        setServerAdmin(Boolean(res.isAdmin));
      })
      .catch(() => undefined)
      .finally(() => {
        if (alive) setLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (loaded) onPendingChange?.(pending.length);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending.length, loaded]);

  const showAdminQueue = (admin || serverAdmin) && pending.length > 0;

  const handleModerate = async (templateId: string, decision: "approved" | "rejected") => {
    if (moderatingId) return;
    setModeratingId(templateId);
    try {
      const res = await moderateCommunityTemplate({ data: { templateId, decision } });
      if (!res.ok) {
        toast.error(en ? "Moderation failed" : "Не получилось обновить статус");
        return;
      }
      setPending((list) => list.filter((x) => x.id !== templateId));
      if (decision === "approved") {
        setTemplates((list) => [res.template, ...list.filter((x) => x.id !== res.template.id)]);
        toast.success(en ? "Template approved" : "Шаблон одобрен и добавлен в библиотеку");
      } else {
        toast.success(en ? "Template rejected" : "Заявка отклонена");
      }
    } catch {
      toast.error(en ? "Moderation failed" : "Не получилось обновить статус");
    } finally {
      setModeratingId(null);
    }
  };

  const handleRemix = useCallback(
    (tpl: CommunityVideoTemplate) => {
      if (onRemixCommunity) onRemixCommunity(tpl);
      else onRemixTemplate?.(toCommunityPromptTemplate(tpl));
    },
    [onRemixCommunity, onRemixTemplate],
  );

  const scrollBy = (dir: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(220, Math.floor(el.clientWidth * 0.8)), behavior: "smooth" });
  };

  const arrow =
    "absolute top-1/2 z-10 hidden size-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-border bg-background/95 text-[20px] font-semibold leading-none text-foreground shadow-md hover:border-foreground/40 lg:inline-flex";

  return (
    <section
      id="hub-gallery-community"
      className="min-w-0 scroll-mt-16"
      data-testid="hub-gallery-community"
    >
      <div className="hub-gallery-head flex flex-wrap items-end justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[17px] font-bold leading-tight text-foreground lg:text-[20px]">
              {en ? "Community templates" : "Шаблоны сообщества"}
            </h3>
            {templates.length > 0 ? (
              <span className="rounded-full bg-[var(--pill)] px-2.5 py-0.5 text-[11px] font-medium text-foreground">
                {templates.length}
              </span>
            ) : null}
          </div>
          <p className="mt-0.5 text-[12.5px] leading-snug text-muted-foreground">
            {en
              ? "Video templates shared by xReels creators - pick one and make your own remix"
              : "Видео-шаблоны от пользователей xReels - выбери ролик и сделай свой ремикс"}
          </p>
        </div>
      </div>

      {showAdminQueue ? (
        <div
          className="mt-3 rounded-[20px] border border-border bg-card/80 p-3.5"
          data-testid="community-templates-moderation-queue"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-[13px] font-semibold text-foreground">
              {en ? `Moderation queue (${pending.length})` : `На модерации (${pending.length})`}
            </p>
            <span className="rounded-full bg-[var(--pill)] px-2.5 py-0.5 text-[11px] font-medium text-foreground">
              {en ? "Admin" : "Модерация"}
            </span>
          </div>
          <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {pending.map((tpl) => {
              const busy = moderatingId === tpl.id;
              return (
                <div
                  key={tpl.id}
                  data-testid={"community-moderation-item-" + tpl.id}
                  className="flex min-w-0 items-center gap-3 rounded-2xl border border-border bg-background/70 p-2.5"
                >
                  <button
                    type="button"
                    onClick={() => setPreview(tpl)}
                    aria-label={tpl.title}
                    className="relative h-16 w-11 shrink-0 cursor-pointer overflow-hidden rounded-xl bg-muted"
                  >
                    {tpl.posterUrl ? (
                      <img src={tpl.posterUrl} alt={tpl.title} className="size-full object-cover" />
                    ) : null}
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-semibold text-foreground">{tpl.title}</p>
                    <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-snug text-muted-foreground">
                      {tpl.prompt}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        data-testid={"community-moderation-approve-" + tpl.id}
                        onClick={() => void handleModerate(tpl.id, "approved")}
                        className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full bg-foreground px-2.5 text-[11.5px] font-semibold text-background transition-opacity hover:opacity-90 disabled:opacity-50"
                      >
                        {busy ? <Loader2 className="size-3 animate-spin" aria-hidden="true" /> : <Check className="size-3" aria-hidden="true" />}
                        <span>{en ? "Approve" : "Одобрить"}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        data-testid={"community-moderation-reject-" + tpl.id}
                        onClick={() => void handleModerate(tpl.id, "rejected")}
                        className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border border-border bg-[var(--pill)] px-2.5 text-[11.5px] font-semibold text-foreground transition-colors hover:bg-muted disabled:opacity-50"
                      >
                        <X className="size-3" aria-hidden="true" />
                        <span>{en ? "Reject" : "Отклонить"}</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {templates.length > 0 ? (
        <div className="relative mt-3 min-w-0" data-testid="hub-slider-community">
          <button
            type="button"
            aria-label={en ? "Previous" : "Назад"}
            onClick={() => scrollBy(-1)}
            className={arrow + " left-0"}
            data-testid="hub-slider-community-prev"
          >
            ‹
          </button>
          <button
            type="button"
            aria-label={en ? "Next" : "Вперёд"}
            onClick={() => scrollBy(1)}
            className={arrow + " right-0"}
            data-testid="hub-slider-community-next"
          >
            ›
          </button>
          <div
            ref={scrollerRef}
            className="flex min-w-0 gap-2.5 overflow-x-auto overscroll-x-contain pb-1 [scrollbar-width:none] lg:gap-3 lg:px-11 [&::-webkit-scrollbar]:hidden"
            data-testid="hub-slider-community-scroller"
          >
            {templates.map((tpl) => (
              <div key={tpl.id} className="w-[44%] shrink-0 [contain:layout_style_paint] sm:w-[30%] lg:w-[23%]">
                <CommunityTemplateCard
                  tpl={tpl}
                  lang={lang}
                  locked={locked}
                  onPreview={setPreview}
                  onRemix={handleRemix}
                  onLockedClick={onLockedClick}
                />
              </div>
            ))}
          </div>
        </div>
      ) : loaded ? (
        <div
          className="mt-3 rounded-[20px] border border-border bg-card/60 px-4 py-4 text-[13px] leading-relaxed text-muted-foreground"
          data-testid="community-templates-empty"
        >
          {en
            ? "No community templates yet - open any finished video in My Content and tap «Publish to templates»."
            : "Пока нет опубликованных шаблонов - открой готовое видео в «Моём контенте» и нажми «Разместить в шаблонах»."}
        </div>
      ) : null}

      {preview ? (
        <CommunityTemplatePreviewModal
          tpl={preview}
          lang={lang}
          locked={locked}
          onClose={() => setPreview(null)}
          onRemix={handleRemix}
          onLockedClick={onLockedClick}
        />
      ) : null}
    </section>
  );
}
