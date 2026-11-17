import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Check, LoaderCircle, Lock, Play, Sparkles, Upload, UserRound } from "lucide-react";
import { Button, cabinetCtaClass, cabinetStickyBarClass } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { useT } from "@/lib/cabinet-i18n";
import { useLang } from "@/lib/i18n";
import { ChoiceChip } from "./ChoiceChip";
import { CodeWordInput, CodeWordPicker, CodeWordRewardInput } from "./CodeWordPicker";
import { SubscribeBar } from "./SubscribeBar";
import { ReachReelsSoon } from "./ReachReelsSoon";
import { ReadyReelPreview } from "./ReadyReelPreview";
import { BackingThumb } from "./BackingThumb";
import { ReelPosterPreview } from "./ReelPosterPreview";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { calendarReelChipClass } from "@/lib/calendar-reel-kind";
import { videoContentType } from "@/lib/upload-queue";
import { CODE_WORD_REWARD_MAX, HOOK_TEXT_MAX, normalizeCodeWord, reelCaption, sanitizeDashes } from "@/lib/hook-text";
import { resolveCodeWords, resolveRewards } from "@/lib/code-words";
import {
  REACH_TEMPLATE_BUCKET,
  REACH_TEMPLATE_MAX_BYTES,
  autoPickCount,
  type ReachTemplateCard,
} from "@/lib/reach-section";
import {
  createReachBatches,
  finishReachTemplateUpload,
  getReachStudio,
  getReachTemplateVideo,
  startReachTemplateUpload,
  type ReachBacking,
  type ReachOwnUpload,
} from "@/lib/reach-section.functions";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";
import type { CodeWordMode } from "@/lib/code-words";

export type ReachStudioData = {
  available: boolean;
  /** Нет доступа к разделу (user_features.reach_reels, 0028): показываем «Скоро». */
  soon?: boolean;
  templates: ReachTemplateCard[];
  ownUploads: ReachOwnUpload[];
  allowance: number;
  active: boolean;
  inWork: number;
  owner: boolean;
};

type CodeWordPatch = { codeWord: string; codeWordMode: CodeWordMode; codeWordReward: string };

type ViewProps = {
  data: ReachStudioData;
  /** Готовые охватные ролики из «Календаря» (kind=reach). */
  ready: CabinetCalendarItem[];
  codeWord: string;
  codeWordMode: CodeWordMode;
  codeWordReward: string;
  rewardPersistable?: boolean | undefined;
  onCodeWord?: ((patch: CodeWordPatch) => void) | undefined;
  /** Поставить в очередь: шаблоны (пусто = автоподбор) и подложка. */
  onBuild: (args: {
    templateIds: string[];
    auto: boolean;
    backing: ReachBacking;
    codeWord: string;
    reward: string;
    /** «Своё на каждый»: слово и оффер для каждого выбранного ролика. */
    perTemplate?: { templateId: string; codeWord: string; reward: string }[];
  }) => Promise<{ ok: boolean; error?: string; count?: number }>;
  /** Сохранённые подложки из общего блока «Ваши подложки» над вкладками. */
  backings: ReachBacking[];
  /** Подложка по умолчанию: выбранная в общем блоке или «Последняя». */
  defaultBacking?: ReachBacking | null | undefined;
  /** Обращение в описании: на «ты» или на «вы». */
  captionTone?: "ty" | "vy" | undefined;
  /** Подложка ушла в охватный ролик: в общем блоке она становится «Последней». */
  onBackingUsed?: ((path: string) => void) | undefined;
  onUploadTemplate: (args: {
    file: File;
    hookText: string;
    person: boolean;
    library: boolean;
    sourceUrl: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onOpenCalendar: () => void;
  onOpenPlan: () => void;
  /** Видео шаблона из базы (подписанная ссылка) - посмотреть без подписки. */
  onWatchTemplate?: ((templateId: string) => Promise<string | null>) | undefined;
};

/**
 * Карточка готового охватного ролика. В плитке - только первый кадр без системного
 * пульта: на iPhone пульт в маленькой плитке закрывал метку и не запускал ролик.
 * Смотреть - по кнопке, в окне с полноценным плеером (как «Смотреть» в «Календаре»).
 */
export function ReachReadyTile({ item }: { item: CabinetCalendarItem }) {
  const t = useT();
  const [watching, setWatching] = useState(false);
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border bg-card p-1.5">
      <button
        type="button"
        className="group relative block aspect-[9/16] w-full overflow-hidden rounded-md bg-muted text-left"
        onClick={() => setWatching(true)}
        aria-label={`${t.calendar.watch}: ${item.hook}`}
      >
        <ReelPosterPreview key={item.url} outputId={item.id} src={item.url} posterUrl={item.posterUrl} controls={false} className="pointer-events-none" />
        <span className={cn("pointer-events-none absolute left-1.5 top-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold", calendarReelChipClass("reach"))}>
          {t.calendar.typeReach}
        </span>
        <span
          className="pointer-events-none absolute inset-0 m-auto flex size-11 items-center justify-center rounded-full bg-black/55 text-white transition group-hover:bg-black/70"
          aria-hidden="true"
        >
          <Play className="ml-0.5 size-5 fill-current" />
        </span>
      </button>
      <span className="line-clamp-2 px-0.5 text-[12px] font-medium leading-snug">{item.hook}</span>
      <Dialog open={watching} onOpenChange={setWatching}>
        <DialogContent className="w-[min(92vw,380px)] max-w-none gap-3 p-3 pt-10" aria-describedby={undefined}>
          <DialogTitle className="sr-only">{t.calendar.watch}</DialogTitle>
          <div className="aspect-[9/16] max-h-[78vh] w-full overflow-hidden rounded-md bg-black">
            {watching && <ReelPosterPreview outputId={item.id} src={item.url} posterUrl={item.posterUrl} autoPlay />}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Раздел «Охватные ролики» без сети: шаблоны, подложка, кодовое слово, сборка. */
export function ReachStudioView({
  data,
  ready,
  codeWord: initialWord,
  codeWordMode,
  codeWordReward: initialReward,
  rewardPersistable = true,
  onCodeWord,
  onBuild,
  backings,
  defaultBacking = null,
  captionTone = "ty",
  onBackingUsed,
  onUploadTemplate,
  onOpenCalendar,
  onOpenPlan,
  onWatchTemplate,
}: ViewProps) {
  const t = useT();
  const { lang } = useLang();
  const [selected, setSelected] = useState<string[]>([]);
  const [auto, setAuto] = useState(false);
  const [wordMode, setWordMode] = useState<CodeWordMode>(codeWordMode);
  const [word, setWord] = useState(initialWord);
  const [reward, setReward] = useState(initialReward);
  /** «Своё на каждый»: слово и оффер по id шаблона. */
  const [words, setWords] = useState<Record<string, string>>({});
  const [rewards, setRewards] = useState<Record<string, string>>({});
  /** Подложка для охватных: из общего блока, по умолчанию выбранная там или «Последняя». */
  const [backingPath, setBackingPath] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [queued, setQueued] = useState<number | null>(null);
  const [ownOpen, setOwnOpen] = useState(false);
  /** Без подписки охватные недоступны: база видна и смотрится, выбора и сборки нет. */
  const locked = !data.active;
  const [watch, setWatch] = useState<{ id: string; hook: string; url: string | null; failed: boolean } | null>(null);
  const openWatch = async (id: string, hook: string) => {
    setWatch({ id, hook, url: null, failed: false });
    let url: string | null = null;
    try {
      url = onWatchTemplate ? await onWatchTemplate(id) : null;
    } catch {
      url = null;
    }
    setWatch((cur) => (cur && cur.id === id ? { ...cur, url, failed: !url } : cur));
  };
  const templates = data.templates;
  const max = data.allowance;
  const autoCount = autoPickCount(max, templates.length);
  const count = auto ? autoCount : selected.length;
  const backing =
    backings.find((b) => b.path === backingPath) ??
    (defaultBacking && backings.some((b) => b.path === defaultBacking.path) ? defaultBacking : backings[0] ?? null);
  // Автоподбор: какие ролики выйдут, заранее не знаем - слово только «одно на все».
  const mode: CodeWordMode = auto && wordMode === "per_reel" ? "single" : wordMode;
  const hookOf = new Map(templates.map((tpl) => [tpl.id, sanitizeDashes(tpl.hook)]));
  const effWords = resolveCodeWords(mode, word, selected.map((id) => words[id]), selected.length);
  const effRewards = resolveRewards(mode, reward, selected.map((id) => rewards[id]), selected.length);
  /** Описание к посту: призыв со словом, а без слова - заголовок ролика. Пустым не бывает. */
  const describe = (hook: string, w: string, gift: string) =>
    (w ? reelCaption(hook, w, lang, captionTone, gift) : "") || hook;

  const toggle = (id: string) => {
    setAuto(false);
    setError(null);
    setSelected((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= max) {
        setError(t.reach.limit(max));
        return prev;
      }
      return [...prev, id];
    });
  };

  const build = async () => {
    setError(null);
    if (!count) return setError(t.reach.needTemplate);
    if (!backing) return setError(t.reach.needBacking);
    const cleanWord = mode === "none" ? "" : normalizeCodeWord(word);
    onCodeWord?.({ codeWord: cleanWord, codeWordMode: mode, codeWordReward: reward });
    setBusy(true);
    try {
      const res = await onBuild({
        templateIds: auto ? [] : selected,
        auto,
        backing,
        codeWord: cleanWord,
        reward: mode === "none" ? "" : reward,
        ...(mode === "per_reel" && !auto
          ? { perTemplate: selected.map((id, i) => ({ templateId: id, codeWord: effWords[i] ?? "", reward: effRewards[i] ?? "" })) }
          : {}),
      });
      if (!res.ok) {
        setError(res.error ? t.serverError(res.error) : t.reach.uploadError);
        return;
      }
      setQueued(res.count ?? count);
      // Эта подложка теперь последняя: в следующий раз она выбрана первой.
      onBackingUsed?.(backing.path);
      setSelected([]);
      setWords({});
      setRewards({});
      setAuto(false);
    } finally {
      setBusy(false);
    }
  };

  if (data.soon) return <ReachReelsSoon />;
  if (!data.available) {
    return (
      <p className="max-w-[760px] rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground" role="status">
        {t.reach.unavailable}
      </p>
    );
  }

  return (
    <section aria-label={t.reach.title} className="max-w-[900px]">
      {queued !== null && (
        <div className="mb-6 flex flex-col gap-3 rounded-lg border border-border bg-card p-4 text-sm sm:flex-row sm:items-center sm:justify-between" role="status">
          <span className="flex items-start gap-2">
            <Check className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden="true" />
            {t.reach.queued(queued)}
          </span>
          <Button variant="outline" size="sm" className="shrink-0" onClick={onOpenCalendar}>{t.reach.toCalendar}</Button>
        </div>
      )}
      {queued === null && data.inWork > 0 && (
        <div className="mb-6 flex items-center gap-2 rounded-lg border border-border bg-card p-4 text-sm" role="status">
          <LoaderCircle className="size-4 animate-spin text-brand" aria-hidden="true" />
          {t.reach.inWork(data.inWork)}
        </div>
      )}

      {locked && (
        <div className="mb-6 flex items-start gap-3 rounded-lg border border-peach/60 bg-card p-4" role="status">
          <Lock className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-sm font-semibold">{t.reach.lockedTitle}</p>
            <p className="mt-1 text-sm text-muted-foreground">{t.reach.lockedText}</p>
          </div>
        </div>
      )}

      <h2 className="text-[17px] font-semibold">{locked ? t.reach.templatesTitleLocked : t.reach.templatesTitle}</h2>
      {templates.length > 0 ? (
        <>
          <p className="mt-1 text-sm text-muted-foreground">{locked ? t.reach.lockedHint : t.reach.templatesHint}</p>
          {!locked && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <ChoiceChip
                active={auto}
                onClick={() => {
                  setError(null);
                  setAuto((v) => !v);
                  setSelected([]);
                }}
                className="flex h-11 items-center gap-2 py-0 text-sm"
              >
                <Sparkles className="size-4" aria-hidden="true" /> {t.reach.auto}
              </ChoiceChip>
              <span className="text-sm text-muted-foreground" aria-live="polite">
                {auto ? t.reach.autoHint(autoCount) : t.reach.selected(selected.length)}
              </span>
            </div>
          )}
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {templates.map((tpl) => {
              const on = !auto && selected.includes(tpl.id);
              return (
                <button
                  key={tpl.id}
                  type="button"
                  {...(locked ? {} : { "aria-pressed": on })}
                  aria-label={locked ? t.reach.watchTemplate(sanitizeDashes(tpl.hook)) : t.reach.selectTemplate(tpl.hook)}
                  onClick={() => (locked ? void openWatch(tpl.id, sanitizeDashes(tpl.hook)) : toggle(tpl.id))}
                  className={cn(
                    "flex flex-col gap-2 rounded-lg border-2 bg-card p-1.5 text-left transition-colors",
                    on ? "border-peach" : "border-transparent hover:border-input",
                  )}
                >
                  <span className="relative block aspect-[9/16] overflow-hidden rounded-md bg-stage">
                    {tpl.previewUrl ? (
                      <img src={tpl.previewUrl} alt="" loading="lazy" className="size-full object-cover" />
                    ) : (
                      <span className="flex size-full items-center justify-center p-2 text-center text-xs text-muted-foreground">
                        {t.reach.noPreview}
                      </span>
                    )}
                    {on && (
                      <span className="absolute right-1.5 top-1.5 flex size-6 items-center justify-center rounded-full bg-peach text-peach-foreground">
                        <Check className="size-4" aria-hidden="true" />
                      </span>
                    )}
                    {locked && (
                      <span
                        className="pointer-events-none absolute inset-0 m-auto flex size-11 items-center justify-center rounded-full bg-black/55 text-white"
                        aria-hidden="true"
                      >
                        <Play className="ml-0.5 size-5 fill-current" />
                      </span>
                    )}
                    <span className="absolute inset-x-1.5 bottom-1.5 flex flex-wrap gap-1">
                      {tpl.hookType === "person" && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                          <UserRound className="size-3" aria-hidden="true" /> {t.reach.person}
                        </span>
                      )}
                      <span className="rounded-full bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                        {tpl.insertPosition === "middle" ? t.reach.insertMiddle : t.reach.insertStart}
                      </span>
                    </span>
                  </span>
                  <span className="line-clamp-3 px-0.5 text-[13px] font-semibold leading-snug">{sanitizeDashes(tpl.hook)}</span>
                  {(tpl.used > 0 || tpl.own) && (
                    <span className="px-0.5 text-[11px] text-muted-foreground">
                      {[tpl.own ? t.reach.own : "", tpl.used > 0 ? t.reach.used : ""].filter(Boolean).join(" · ")}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </>
      ) : (
        <div className="mt-3 rounded-lg border border-border bg-card p-4">
          <p className="font-semibold">{t.reach.emptyTitle}</p>
          <p className="mt-1 text-sm text-muted-foreground">{t.reach.emptyText}</p>
        </div>
      )}

      {!locked && (
        <>
          <h2 className="mt-9 text-[17px] font-semibold">{t.reach.backingTitle}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t.reach.backingHint}</p>
          {backings.length > 0 ? (
            <div className="-mx-6 mt-3 flex snap-x scroll-px-6 gap-2.5 overflow-x-auto px-6 pb-1 sm:mx-0 sm:px-0" role="radiogroup" aria-label={t.reach.backingTitle}>
              {backings.map((b) => {
                const on = b.path === backing?.path;
                return (
                  <button
                    key={b.path}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    aria-label={t.reach.backingPick(b.name)}
                    onClick={() => {
                      setError(null);
                      setBackingPath(b.path);
                    }}
                    className={cn(
                      "relative block aspect-[9/16] w-[76px] shrink-0 snap-start overflow-hidden rounded-lg border-2 bg-stage sm:w-[88px]",
                      on ? "border-peach" : "border-transparent hover:border-input",
                    )}
                  >
                    <BackingThumb key={b.url} backing={b} className="pointer-events-none" />
                    {on && (
                      <span className="pointer-events-none absolute right-1 top-1 flex size-6 items-center justify-center rounded-full bg-peach text-peach-foreground">
                        <Check className="size-4" aria-hidden="true" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="mt-3 rounded-lg border border-dashed border-input p-3 text-sm text-muted-foreground">{t.reach.backingEmpty}</p>
          )}

          <h2 className="mt-9 text-[17px] font-semibold">{t.reach.codeTitle}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t.reach.codeHint}</p>
          <div className="mt-3">
            <CodeWordPicker
              mode={mode}
              word={word}
              disabled={busy}
              onMode={(next) => {
                if (next === "per_reel" && auto) setAuto(false);
                setWordMode(next);
              }}
              onWord={setWord}
              reward={reward}
              onReward={(v) => setReward(v.slice(0, CODE_WORD_REWARD_MAX))}
              rewardPersistable={rewardPersistable}
            />
          </div>
          {!auto && selected.length > 0 && (
            <ul className="mt-4 grid max-w-[760px] gap-3" aria-label={t.reach.reelsTitle}>
              {selected.map((id, i) => {
                const hook = hookOf.get(id) ?? "";
                return (
                  <li key={id} className="min-w-0 rounded-lg border border-border bg-card p-3">
                    <p className="line-clamp-2 text-sm font-semibold">{t.reach.reelLabel(i + 1, hook)}</p>
                    {mode === "per_reel" && (
                      <div className="mt-2 grid gap-2 sm:grid-cols-2">
                        <CodeWordInput
                          index={i}
                          value={words[id] ?? ""}
                          fallback={word}
                          disabled={busy}
                          onChange={(value) => setWords((cur) => ({ ...cur, [id]: value }))}
                        />
                        <CodeWordRewardInput
                          index={i}
                          value={rewards[id] ?? ""}
                          fallback={reward}
                          disabled={busy}
                          persistable={rewardPersistable}
                          onChange={(value) => setRewards((cur) => ({ ...cur, [id]: value.slice(0, CODE_WORD_REWARD_MAX) }))}
                        />
                      </div>
                    )}
                    <p className="mt-2 break-words text-xs text-muted-foreground">
                      <span className="font-semibold text-foreground">{t.reach.captionLabel}:</span>{" "}
                      {describe(hook, effWords[i] ?? "", effRewards[i] ?? "")}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
          {auto && <p className="mt-3 text-xs text-muted-foreground">{t.reach.captionAuto}</p>}

          <div className={cabinetStickyBarClass} data-sticky-cta="">
            <Button
              variant="hero"
              size="xl"
              className={`sm:w-auto ${cabinetCtaClass}`}
              disabled={busy || locked || templates.length === 0}
              onClick={() => void build()}
            >
              {busy && <LoaderCircle className="animate-spin" aria-hidden="true" />}
              {count > 0 ? t.reach.build(count) : t.memes.cardButton}
            </Button>
            <p className="mt-1.5 truncate px-1 text-xs text-muted-foreground" aria-live="polite">
              {backing ? t.reach.backingChosen(backing.name) : t.reach.needBacking}
            </p>
            {error && <p className="mt-1.5 px-1 text-sm text-destructive" role="alert">{error}</p>}
          </div>
        </>
      )}

      {ready.length > 0 && (
        <>
          <h2 className="mt-10 text-[17px] font-semibold">{t.reach.readyTitle}</h2>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {ready.slice(0, 8).map((item) => (
              <ReachReadyTile key={item.id} item={item} />
            ))}
          </div>
          <Button variant="outline" size="sm" className="mt-3" onClick={onOpenCalendar}>{t.reach.toCalendar}</Button>
        </>
      )}

      {/* Свой трендовый ролик - тоже часть сборки: без подписки не показываем. */}
      {!locked && (
        <div className="mt-10 rounded-lg border border-border bg-card p-4">
          <h2 className="text-[15px] font-semibold">{t.reach.ownTitle}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t.reach.ownHint}</p>
          {data.ownUploads.length > 0 && (
            <ul className="mt-3 space-y-1 text-sm" aria-label={t.reach.ownStatusTitle}>
              {data.ownUploads.map((u) => (
                <li key={u.id} className="flex items-center justify-between gap-3">
                  <span className="truncate">{u.hook || "…"}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{t.reach.ownStatus[u.status] ?? u.status}</span>
                </li>
              ))}
            </ul>
          )}
          {!ownOpen ? (
            <Button variant="outline" size="sm" className="mt-3" onClick={() => setOwnOpen(true)}>
              {t.reach.ownOpen}
            </Button>
          ) : (
            <OwnTemplateForm owner={data.owner} onSubmit={onUploadTemplate} />
          )}
        </div>
      )}

      {locked && (
        <>
          {/* Одна плашка вместо кнопки сборки: на телефоне вплотную к нижнему меню. Запас снизу, чтобы не закрывала конец. */}
          <div className="h-16 lg:hidden" aria-hidden="true" />
          <SubscribeBar aboveTabBar stickyCta onSubscribe={onOpenPlan} />
        </>
      )}

      <Dialog open={watch !== null} onOpenChange={(open) => !open && setWatch(null)}>
        <DialogContent className="w-[min(92vw,380px)] max-w-none gap-3 p-3 pt-10" aria-describedby={undefined}>
          <DialogTitle className="line-clamp-2 px-1 text-sm font-semibold">{watch?.hook ?? ""}</DialogTitle>
          <div className="flex aspect-[9/16] max-h-[72vh] w-full items-center justify-center overflow-hidden rounded-md bg-black">
            {watch?.url ? (
              <ReadyReelPreview src={watch.url} autoPlay />
            ) : watch?.failed ? (
              <p className="p-4 text-center text-sm text-white/80" role="alert">{t.reach.watchError}</p>
            ) : (
              <LoaderCircle className="size-6 animate-spin text-white/80" aria-label={t.page.loading} />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}

function OwnTemplateForm({
  owner,
  onSubmit,
}: {
  owner: boolean;
  onSubmit: ViewProps["onUploadTemplate"];
}) {
  const t = useT();
  const [file, setFile] = useState<File | null>(null);
  const [hook, setHook] = useState("");
  const [person, setPerson] = useState(false);
  const [rights, setRights] = useState(false);
  const [library, setLibrary] = useState(false);
  const [sourceUrl, setSourceUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const ready = Boolean(file) && hook.trim().length >= 2 && rights && !busy;

  const submit = async () => {
    if (!file || !ready) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await onSubmit({ file, hookText: sanitizeDashes(hook.trim()), person, library, sourceUrl: sourceUrl.trim() });
      if (res.ok) {
        setMsg({ ok: true, text: t.reach.ownDone });
        setFile(null);
        setHook("");
        setRights(false);
      } else setMsg({ ok: false, text: res.error ? t.serverError(res.error) : t.reach.uploadError });
    } catch {
      setMsg({ ok: false, text: t.reach.uploadError });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-3 grid max-w-[560px] gap-3">
      <div className="text-sm">
        <span className="font-semibold">{t.reach.ownFile}</span>
        <label className="mt-2 flex min-h-12 cursor-pointer items-center gap-2 rounded-lg border border-dashed border-input bg-background px-3 py-2">
          <Upload className="size-4 shrink-0 text-brand" aria-hidden="true" />
          <span className="truncate">{file ? file.name : t.reach.ownPick}</span>
          <input
            type="file"
            accept="video/mp4,video/quicktime,.mp4,.mov"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              setFile(f && f.size <= REACH_TEMPLATE_MAX_BYTES && videoContentType(f) ? f : null);
            }}
          />
        </label>
      </div>
      <label className="block text-sm">
        <span className="font-semibold">{t.reach.ownHook}</span>
        <Input
          value={hook}
          maxLength={HOOK_TEXT_MAX}
          placeholder={t.reach.ownHookPlaceholder}
          onChange={(e) => setHook(e.target.value)}
          className="mt-2 h-12"
        />
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-0.5 size-4 accent-[var(--peach)]" checked={person} onChange={(e) => setPerson(e.target.checked)} />
        {t.reach.ownPerson}
      </label>
      {owner && (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5 size-4" checked={library} onChange={(e) => setLibrary(e.target.checked)} />
          {t.reach.libraryToggle}
        </label>
      )}
      {owner && library && (
        <Input value={sourceUrl} placeholder={t.reach.librarySource} aria-label={t.reach.librarySource} onChange={(e) => setSourceUrl(e.target.value)} className="h-12" />
      )}
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-0.5 size-4" checked={rights} onChange={(e) => setRights(e.target.checked)} />
        {library ? t.reach.libraryRights : t.reach.ownRights}
      </label>
      <Button size="lg" disabled={!ready} onClick={() => void submit()}>
        {busy && <LoaderCircle className="animate-spin" aria-hidden="true" />}
        {t.reach.ownSubmit}
      </Button>
      {msg && (
        <p className={cn("text-sm", msg.ok ? "text-muted-foreground" : "text-destructive")} role="status">
          {msg.text}
        </p>
      )}
    </div>
  );
}

/** Контейнер: грузит данные раздела и связывает вид с серверными функциями. */
export function ReachStudio({
  niche,
  ready,
  codeWord,
  codeWordMode,
  codeWordReward,
  rewardPersistable,
  onCodeWord,
  onQueued,
  onOpenCalendar,
  onOpenPlan,
  backings,
  defaultBacking,
  captionTone,
  onBackingUsed,
}: Omit<ViewProps, "data" | "onBuild" | "onUploadTemplate"> & {
  niche: string | null;
  onQueued: (count?: number) => void;
}) {
  const t = useT();
  const { lang } = useLang();
  const load = useServerFn(getReachStudio);
  const create = useServerFn(createReachBatches);
  const startUpload = useServerFn(startReachTemplateUpload);
  const finishUpload = useServerFn(finishReachTemplateUpload);
  const watchVideo = useServerFn(getReachTemplateVideo);
  const [data, setData] = useState<ReachStudioData | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    try {
      setFailed(false);
      setData(await load());
    } catch (e) {
      console.error("reach studio load failed", e);
      setFailed(true);
    }
  }, [load]);

  useEffect(() => {
    void reload();
  }, [reload]);

  if (failed && !data) {
    return (
      <div className="max-w-[760px] rounded-lg border border-border bg-card p-4" role="alert">
        <p className="text-sm">{t.reach.loadError}</p>
        <Button variant="outline" size="sm" className="mt-3" onClick={() => void reload()}>{t.reach.retry}</Button>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="flex items-center gap-3 py-10 text-muted-foreground" role="status">
        <LoaderCircle className="size-5 animate-spin" aria-hidden="true" /> {t.page.loading}
      </div>
    );
  }

  const nicheId = (["expert", "beauty", "realty", "auto", "fitness", "food"] as const).find((n) => n === niche) ?? null;

  return (
    <ReachStudioView
      data={data}
      ready={ready}
      codeWord={codeWord}
      codeWordMode={codeWordMode}
      codeWordReward={codeWordReward}
      rewardPersistable={rewardPersistable}
      onCodeWord={onCodeWord}
      onOpenCalendar={onOpenCalendar}
      onOpenPlan={onOpenPlan}
      onWatchTemplate={async (templateId) => {
        const res = await watchVideo({ data: { templateId } });
        return res.ok ? res.url : null;
      }}
      backings={backings}
      defaultBacking={defaultBacking}
      captionTone={captionTone}
      onBackingUsed={onBackingUsed}
      onBuild={async ({ templateIds, auto, backing, codeWord: word, reward, perTemplate }) => {
        const res = await create({
          data: {
            templateIds,
            auto,
            backing: { path: backing.path, name: backing.name, size: backing.size, contentType: backing.contentType },
            ...(word ? { codeWord: word } : {}),
            ...(reward ? { codeWordReward: reward } : {}),
            ...(perTemplate?.length ? { perTemplate } : {}),
            niche: nicheId,
            lang,
          },
        });
        if (!res.ok) return { ok: false, error: res.error };
        onQueued(res.ids.length);
        void reload();
        return { ok: true, count: res.ids.length };
      }}
      onUploadTemplate={async ({ file, hookText, person, library, sourceUrl }) => {
        const contentType = /\.mov$/i.test(file.name) || file.type === "video/quicktime" ? "video/quicktime" : "video/mp4";
        const started = await startUpload({
          data: {
            fileName: file.name.slice(0, 255),
            size: file.size,
            contentType,
            hookText,
            hookType: person ? "person" : "unknown",
            ...(library && sourceUrl ? { sourceUrl } : {}),
            library,
            rightsConfirmed: true,
          },
        });
        if (!started.ok) return { ok: false, error: started.error };
        const { error } = await supabase.storage
          .from(REACH_TEMPLATE_BUCKET)
          .uploadToSignedUrl(started.path, started.token, file, { contentType });
        if (error) return { ok: false };
        const done = await finishUpload({ data: { templateId: started.templateId } });
        if (!done.ok) return { ok: false, error: done.error };
        void reload();
        return { ok: true };
      }}
    />
  );
}
