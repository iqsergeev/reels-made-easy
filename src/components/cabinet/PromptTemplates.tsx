import { useRef, useState } from "react";
import { Box, Building2, ChevronDown, Clapperboard, Image as ImageIcon, LayoutTemplate, Megaphone, Mic, Move3d, Play, Quote, Sun, User } from "lucide-react";
import { cn } from "@/lib/utils";
import type { PromptTemplate } from "@/lib/prompt-templates";

const ICONS = { film: Clapperboard, box: Box, quote: Quote, move: Move3d, sun: Sun, mic: Mic, image: ImageIcon, user: User, layout: LayoutTemplate, megaphone: Megaphone, city: Building2 } as const;
const TONES = {
  dark: "bg-gradient-to-br from-neutral-800 to-neutral-950 text-white",
  mid: "bg-gradient-to-br from-neutral-400 to-neutral-600 text-white",
  light: "bg-gradient-to-br from-neutral-100 to-neutral-300 text-neutral-900",
} as const;

function VideoTemplateCard({
  t,
  lang,
  onPick,
  sec,
  testId,
}: {
  t: PromptTemplate;
  lang: "ru" | "en";
  onPick: (t: PromptTemplate) => void;
  sec?: ((n: number) => string) | undefined;
  testId: string;
}) {
  const [active, setActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const en = lang === "en";

  const activate = () => {
    setActive(true);
    const v = videoRef.current;
    if (v) {
      const p = v.play();
      if (p && typeof p.catch === "function") p.catch(() => {});
    }
  };

  const deactivate = () => {
    setActive(false);
    const v = videoRef.current;
    if (v) {
      v.pause();
      try {
        v.currentTime = 0;
      } catch {
        // ignore if metadata is not loaded yet
      }
    }
  };

  return (
    <button
      type="button"
      onClick={() => onPick(t)}
      onMouseEnter={activate}
      onMouseLeave={deactivate}
      onFocus={activate}
      onBlur={deactivate}
      className="group relative flex min-w-0 cursor-pointer flex-col overflow-hidden rounded-2xl border border-border bg-neutral-950 text-left transition-all duration-200 hover:border-foreground/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground/40"
      data-testid={testId + "-card"}
      data-template={t.id}
      data-active={active ? "true" : "false"}
    >
      <span className="relative block aspect-[4/5] w-full overflow-hidden bg-neutral-950">
        {t.posterUrl ? (
          <img
            src={t.posterUrl}
            alt={t.title[lang]}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            data-testid={testId + "-poster"}
          />
        ) : null}
        <video
          ref={videoRef}
          src={t.videoUrl}
          poster={t.posterUrl}
          muted
          loop
          playsInline
          preload="none"
          aria-hidden="true"
          className={cn(
            "absolute inset-0 h-full w-full object-cover transition-opacity duration-200",
            active ? "opacity-100" : "opacity-0",
          )}
          data-testid={testId + "-video"}
        />

        {/* Верхняя строка: формат, длительность и значок play */}
        <span className="pointer-events-none absolute inset-x-2 top-2 flex items-center justify-between gap-1">
          <span className="flex items-center gap-1">
            <span className="rounded-full bg-black/65 px-1.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-sm">
              {t.aspect}
            </span>
            {t.duration && sec ? (
              <span className="rounded-full bg-black/65 px-1.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-sm">
                {sec(t.duration)}
              </span>
            ) : null}
          </span>
          <span
            className={cn(
              "flex size-6 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-sm transition-opacity duration-200",
              active ? "opacity-0" : "opacity-100",
            )}
            aria-hidden="true"
          >
            <Play className="ml-0.5 size-3 fill-current" />
          </span>
        </span>

        {/* Нижняя подпись по умолчанию (скрывается при всплытии промпта) */}
        <span
          className={cn(
            "pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent px-2.5 pb-2.5 pt-8 transition-opacity duration-200",
            active ? "opacity-0" : "opacity-100",
          )}
        >
          <span className="block truncate text-[13px] font-semibold text-white">{t.title[lang]}</span>
          <span className="mt-0.5 hidden text-[11px] text-white/75 sm:line-clamp-1">{t.lead[lang]}</span>
          <span className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-white/75 sm:hidden">
            {t.prompt[lang]}
          </span>
        </span>

        {/* Всплывающий оверлей с промптом при наведении или фокусе */}
        <span
          className={cn(
            "pointer-events-none absolute inset-x-0 bottom-0 flex flex-col bg-gradient-to-t from-black/95 via-black/90 to-black/70 px-2.5 pb-2.5 pt-6 backdrop-blur-[2px] transition-all duration-200",
            active ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0",
          )}
          data-testid={testId + "-prompt-overlay"}
          data-active={active ? "true" : "false"}
        >
          <span className="truncate text-[12px] font-semibold text-white">{t.title[lang]}</span>
          <span className="mt-1 line-clamp-5 text-[11px] leading-snug text-white/90">
            {t.prompt[lang]}
          </span>
          <span className="mt-2 inline-flex w-fit items-center rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-medium text-white">
            {en ? "Click to use" : "Нажми, чтобы подставить"}
          </span>
        </span>
      </span>
    </button>
  );
}

function ImageTemplateCard({
  t,
  lang,
  onPick,
  testId,
}: {
  t: PromptTemplate;
  lang: "ru" | "en";
  onPick: (t: PromptTemplate) => void;
  testId: string;
}) {
  const [active, setActive] = useState(false);
  const en = lang === "en";

  return (
    <button
      type="button"
      onClick={() => onPick(t)}
      onMouseEnter={() => setActive(true)}
      onMouseLeave={() => setActive(false)}
      onFocus={() => setActive(true)}
      onBlur={() => setActive(false)}
      className="group relative flex min-w-0 cursor-pointer flex-col overflow-hidden rounded-2xl border border-border bg-neutral-950 text-left transition-all duration-200 hover:border-foreground/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground/40"
      data-testid={testId + "-card"}
      data-template={t.id}
      data-active={active ? "true" : "false"}
    >
      <span className="relative block aspect-[4/5] w-full overflow-hidden bg-neutral-950">
        <img
          src={t.imageUrl}
          alt={t.title[lang]}
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
          data-testid={testId + "-image"}
        />

        {/* Верхняя строка: формат кадра */}
        <span className="pointer-events-none absolute inset-x-2 top-2 flex items-center justify-between gap-1">
          <span className="rounded-full bg-black/65 px-1.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-sm">
            {t.aspect}
          </span>
        </span>

        {/* Нижняя подпись по умолчанию (скрывается при всплытии промпта) */}
        <span
          className={cn(
            "pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent px-2.5 pb-2.5 pt-8 transition-opacity duration-200",
            active ? "opacity-0" : "opacity-100",
          )}
        >
          <span className="block truncate text-[13px] font-semibold text-white">{t.title[lang]}</span>
          <span className="mt-0.5 hidden text-[11px] text-white/75 sm:line-clamp-1">{t.lead[lang]}</span>
          <span className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-white/75 sm:hidden">
            {t.prompt[lang]}
          </span>
        </span>

        {/* Всплывающий оверлей с промптом при наведении или фокусе */}
        <span
          className={cn(
            "pointer-events-none absolute inset-x-0 bottom-0 flex flex-col bg-gradient-to-t from-black/95 via-black/90 to-black/70 px-2.5 pb-2.5 pt-6 backdrop-blur-[2px] transition-all duration-200",
            active ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0",
          )}
          data-testid={testId + "-prompt-overlay"}
          data-active={active ? "true" : "false"}
        >
          <span className="truncate text-[12px] font-semibold text-white">{t.title[lang]}</span>
          <span className="mt-1 line-clamp-5 text-[11px] leading-snug text-white/90">
            {t.prompt[lang]}
          </span>
          <span className="mt-2 inline-flex w-fit items-center rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-medium text-white">
            {en ? "Click to use" : "Нажми, чтобы подставить"}
          </span>
        </span>
      </span>
    </button>
  );
}

/** Галерея шаблонов промптов (1.524): визуальные карточки с превью и всплывающим промптом для видео и картинок. */
export function PromptTemplates({
  templates,
  lang,
  defaultOpen,
  onPick,
  sec,
  testId,
}: {
  templates: readonly PromptTemplate[];
  lang: "ru" | "en";
  defaultOpen: boolean;
  onPick: (t: PromptTemplate) => void;
  sec?: (n: number) => string;
  testId: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const en = lang === "en";
  return (
    <div className="mx-auto w-full min-w-0 max-w-[760px]" data-testid={testId}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full cursor-pointer items-center gap-1.5 px-1 py-1.5 text-left text-[13px] font-semibold text-muted-foreground hover:text-foreground"
        data-testid={testId + "-toggle"}
      >
        <LayoutTemplate className="size-4" aria-hidden="true" />
        <span>{en ? "Templates" : "Шаблоны"}</span>
        <span className="font-normal">{en ? "- pick one and edit" : "- выбери и поправь под себя"}</span>
        <ChevronDown className={cn("ml-auto size-4 transition-transform", open && "rotate-180")} aria-hidden="true" />
      </button>
      {open ? (
        <div className="mt-1.5 grid min-w-0 grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
          {templates.map((t) => {
            if (t.videoUrl) {
              return <VideoTemplateCard key={t.id} t={t} lang={lang} onPick={onPick} sec={sec} testId={testId} />;
            }
            if (t.imageUrl) {
              return <ImageTemplateCard key={t.id} t={t} lang={lang} onPick={onPick} testId={testId} />;
            }
            const Icon = ICONS[t.icon];
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onPick(t)}
                className="group flex min-w-0 cursor-pointer flex-col overflow-hidden rounded-2xl border border-border bg-card text-left transition-colors hover:border-foreground/40"
                data-testid={testId + "-card"}
                data-template={t.id}
              >
                <span className={cn("relative flex h-16 w-full items-center justify-center", TONES[t.tone])}>
                  <Icon className="size-6 opacity-80" aria-hidden="true" />
                  <span className="absolute bottom-1.5 left-1.5 flex gap-1">
                    <span className="rounded-full bg-background/85 px-1.5 py-0.5 text-[11px] font-medium text-foreground">{t.aspect}</span>
                    {t.duration && sec ? <span className="rounded-full bg-background/85 px-1.5 py-0.5 text-[11px] font-medium text-foreground">{sec(t.duration)}</span> : null}
                  </span>
                </span>
                <span className="flex min-w-0 flex-col gap-0.5 px-2.5 py-2">
                  <span className="truncate text-[13px] font-semibold">{t.title[lang]}</span>
                  <span className="line-clamp-1 text-[12px] text-muted-foreground">{t.lead[lang]}</span>
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
