import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Check, LoaderCircle, Play, Sparkles, Trash2, Upload, UserRound } from "lucide-react";
import { Button, cabinetCtaClass } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { useT } from "@/lib/cabinet-i18n";
import { useLang } from "@/lib/i18n";
import { ChoiceChip } from "./ChoiceChip";
import { BackingExamples } from "./BackingExamples";
import { DemoPaywall } from "./DemoEnded";
import { ReadyReelPreview } from "./ReadyReelPreview";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { calendarReelChipClass } from "@/lib/calendar-reel-kind";
import { createVideoUpload } from "@/lib/resumable-upload";
import { uploadPercent, videoContentType } from "@/lib/upload-queue";
import { CODE_WORD_MAX, CODE_WORD_REWARD_MAX, HOOK_TEXT_MAX, normalizeCodeWord, sanitizeDashes } from "@/lib/hook-text";
import {
  REACH_SOURCE_BUCKET,
  REACH_TEMPLATE_BUCKET,
  REACH_TEMPLATE_MAX_BYTES,
  autoPickCount,
  safeFileName,
  type ReachTemplateCard,
} from "@/lib/reach-section";
import {
  createReachBatches,
  deleteReachBacking,
  finishReachTemplateUpload,
  getReachStudio,
  saveReachBacking,
  startReachTemplateUpload,
  type ReachBacking,
  type ReachOwnUpload,
} from "@/lib/reach-section.functions";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";
import type { CodeWordMode } from "@/lib/code-words";

export type ReachStudioData = {
  available: boolean;
  templates: ReachTemplateCard[];
  ownUploads: ReachOwnUpload[];
  backings: ReachBacking[];
  /** «Ваши подложки» хранятся в user_backings (0021): можно удалять. Без миграции - только выбор. */
  backingLibrary?: boolean;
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
  onBuild: (args: { templateIds: string[]; auto: boolean; backing: ReachBacking; codeWord: string; reward: string }) => Promise<{ ok: boolean; error?: string; count?: number }>;
  /** Загрузить новую подложку; она сохраняется в «Ваши подложки» и возвращается для выбора. */
  onUploadBacking: (file: File, onProgress: (percent: number) => void) => Promise<ReachBacking>;
  /** Удалить свою подложку из «Ваших подложек» вместе с файлом. */
  onDeleteBacking?: ((path: string) => Promise<{ ok: boolean; error?: string }>) | undefined;
  onUploadTemplate: (args: {
    file: File;
    hookText: string;
    person: boolean;
    library: boolean;
    sourceUrl: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onOpenCalendar: () => void;
  onOpenPlan: () => void;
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
        <ReadyReelPreview key={item.url} src={item.url} controls={false} className="pointer-events-none" />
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
            {watching && <ReadyReelPreview src={item.url} autoPlay />}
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
  onUploadBacking,
  onDeleteBacking,
  onUploadTemplate,
  onOpenCalendar,
  onOpenPlan,
}: ViewProps) {
  const t = useT();
  const [selected, setSelected] = useState<string[]>([]);
  const [auto, setAuto] = useState(false);
  const [backings, setBackings] = useState<ReachBacking[]>(data.backings);
  const [backingPath, setBackingPath] = useState<string | null>(data.backings[0]?.path ?? null);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [withWord, setWithWord] = useState(codeWordMode !== "none");
  const [word, setWord] = useState(initialWord);
  const [reward, setReward] = useState(initialReward);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [queued, setQueued] = useState<number | null>(null);
  const [ownOpen, setOwnOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  useEffect(() => {
    setBackings((prev) => {
      const known = new Set(data.backings.map((b) => b.path));
      return [...data.backings, ...prev.filter((b) => !known.has(b.path))];
    });
    setBackingPath((p) => p ?? data.backings[0]?.path ?? null);
  }, [data.backings]);

  const locked = !data.active && data.allowance <= 0;
  const templates = data.templates;
  const max = data.allowance;
  const autoCount = autoPickCount(max, templates.length);
  const count = auto ? autoCount : selected.length;
  const backing = backings.find((b) => b.path === backingPath) ?? null;
  const canDelete = Boolean(data.backingLibrary && onDeleteBacking);
  // «Последняя» - подложка, которая позже всех ушла в охватный ролик (она же выбрана по умолчанию).
  const lastUsedPath = backings.reduce<ReachBacking | null>(
    (best, b) => (b.lastUsedAt && (!best?.lastUsedAt || b.lastUsedAt > best.lastUsedAt) ? b : best),
    null,
  )?.path;

  const removeBacking = async (path: string) => {
    if (!onDeleteBacking) return;
    setError(null);
    setDeleting(path);
    try {
      const res = await onDeleteBacking(path);
      if (!res.ok) {
        setError(res.error ? t.serverError(res.error) : t.reach.backingDeleteError);
        return;
      }
      const rest = backings.filter((b) => b.path !== path);
      setBackings(rest);
      if (backingPath === path) setBackingPath(rest[0]?.path ?? null);
    } catch {
      setError(t.reach.backingDeleteError);
    } finally {
      setDeleting(null);
      setConfirmDelete(null);
    }
  };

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

  const pickFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!videoContentType(file)) {
      setError(t.reach.uploadVideoOnly);
      return;
    }
    setError(null);
    setUploadPct(0);
    try {
      const next = await onUploadBacking(file, setUploadPct);
      setBackings((prev) => [next, ...prev.filter((b) => b.path !== next.path)]);
      setBackingPath(next.path);
    } catch {
      setError(t.reach.uploadError);
    } finally {
      setUploadPct(null);
    }
  };

  const build = async () => {
    setError(null);
    if (!count) return setError(t.reach.needTemplate);
    if (!backing) return setError(t.reach.needBacking);
    const cleanWord = withWord ? normalizeCodeWord(word) : "";
    onCodeWord?.({ codeWord: cleanWord, codeWordMode: withWord ? "single" : "none", codeWordReward: reward });
    setBusy(true);
    try {
      const res = await onBuild({
        templateIds: auto ? [] : selected,
        auto,
        backing,
        codeWord: cleanWord,
        reward: withWord ? reward : "",
      });
      if (!res.ok) {
        setError(res.error ? t.serverError(res.error) : t.reach.uploadError);
        return;
      }
      setQueued(res.count ?? count);
      // Эта подложка теперь последняя: в следующий раз она выбрана первой.
      const usedAt = new Date().toISOString();
      setBackings((prev) => {
        const used = prev.find((b) => b.path === backing.path);
        return used ? [{ ...used, lastUsedAt: usedAt }, ...prev.filter((b) => b.path !== backing.path)] : prev;
      });
      setSelected([]);
      setAuto(false);
    } finally {
      setBusy(false);
    }
  };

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
        <div className="mb-8">
          <DemoPaywall onOpenPlan={onOpenPlan} />
        </div>
      )}

      <h2 className="text-[17px] font-semibold">{t.reach.templatesTitle}</h2>
      {templates.length > 0 ? (
        <>
          <p className="mt-1 text-sm text-muted-foreground">{t.reach.templatesHint}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <ChoiceChip
              active={auto}
              disabled={locked}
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
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {templates.map((tpl) => {
              const on = !auto && selected.includes(tpl.id);
              return (
                <button
                  key={tpl.id}
                  type="button"
                  aria-pressed={on}
                  aria-label={t.reach.selectTemplate(tpl.hook)}
                  disabled={locked}
                  onClick={() => toggle(tpl.id)}
                  className={cn(
                    "flex flex-col gap-2 rounded-lg border-2 bg-card p-1.5 text-left transition-colors disabled:opacity-60",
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

      <h2 className="mt-9 text-[17px] font-semibold">{t.reach.backingTitle}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t.reach.backingHint}</p>
      <div className="-mx-6 mt-3 flex snap-x scroll-px-6 gap-3 overflow-x-auto px-6 pb-2 sm:mx-0 sm:px-0">
        {backings.map((b) => {
          const on = b.path === backingPath;
          const asking = confirmDelete === b.path;
          return (
            <div key={b.path} className="relative w-[104px] shrink-0 snap-start sm:w-[120px]">
              <button
                type="button"
                aria-pressed={on}
                aria-label={t.reach.backingUse(b.name)}
                onClick={() => setBackingPath(b.path)}
                className={cn(
                  "relative block w-full overflow-hidden rounded-lg border-2 bg-stage",
                  on ? "border-peach" : "border-transparent hover:border-input",
                )}
              >
                <video src={`${b.url}#t=0.5`} muted playsInline preload="metadata" className="aspect-[9/16] w-full object-cover" />
                {on && (
                  <span className="absolute right-1.5 top-1.5 flex size-6 items-center justify-center rounded-full bg-peach text-peach-foreground">
                    <Check className="size-4" aria-hidden="true" />
                  </span>
                )}
                {b.path === lastUsedPath && (
                  <span className="absolute inset-x-1.5 bottom-1.5 truncate rounded-full bg-black/60 px-1.5 py-0.5 text-center text-[10px] font-semibold text-white">
                    {t.reach.backingLast}
                  </span>
                )}
              </button>
              {canDelete && !asking && (
                <button
                  type="button"
                  aria-label={t.reach.backingDelete(b.name)}
                  disabled={deleting !== null || busy}
                  onClick={() => setConfirmDelete(b.path)}
                  className="absolute left-1.5 top-1.5 flex size-7 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80 disabled:opacity-50"
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                </button>
              )}
              {canDelete && asking && (
                <div
                  role="group"
                  aria-label={t.reach.backingDeleteAsk}
                  className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-lg bg-black/75 p-2 text-center text-xs font-semibold text-white"
                >
                  <span>{t.reach.backingDeleteAsk}</span>
                  <button
                    type="button"
                    disabled={deleting !== null}
                    onClick={() => void removeBacking(b.path)}
                    className="flex h-8 w-full items-center justify-center gap-1 rounded-full bg-destructive px-2 text-destructive-foreground disabled:opacity-60"
                  >
                    {deleting === b.path && <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />}
                    {t.reach.backingDeleteYes}
                  </button>
                  <button
                    type="button"
                    disabled={deleting !== null}
                    onClick={() => setConfirmDelete(null)}
                    className="h-8 w-full rounded-full bg-white/15 px-2 disabled:opacity-60"
                  >
                    {t.reach.backingDeleteNo}
                  </button>
                </div>
              )}
            </div>
          );
        })}
        <label
          className={cn(
            "flex aspect-[9/16] w-[104px] shrink-0 cursor-pointer snap-start flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-input bg-card p-2 text-center text-xs font-semibold sm:w-[120px]",
            uploadPct !== null && "pointer-events-none opacity-70",
          )}
        >
          {uploadPct !== null ? (
            <>
              <LoaderCircle className="size-5 animate-spin text-brand" aria-hidden="true" />
              <span role="status">{t.reach.uploading(uploadPct)}</span>
            </>
          ) : (
            <>
              <Upload className="size-5 text-brand" aria-hidden="true" />
              {t.reach.uploadNew}
            </>
          )}
          <input type="file" accept="video/*,.mov,.mp4" className="sr-only" onChange={(e) => void pickFile(e)} disabled={uploadPct !== null} />
        </label>
      </div>
      {backings.length === 0 && (
        <>
          <p className="mt-2 text-sm text-muted-foreground">{t.reach.backingNone}</p>
          <BackingExamples className="mt-4" />
        </>
      )}

      <h2 className="mt-9 text-[17px] font-semibold">{t.reach.codeTitle}</h2>
      <div className="mt-3 grid max-w-[560px] grid-cols-2 gap-2">
        <ChoiceChip active={withWord} onClick={() => setWithWord(true)} className="h-11 py-0 text-center text-sm">
          {t.reach.codeWith}
        </ChoiceChip>
        <ChoiceChip active={!withWord} onClick={() => setWithWord(false)} className="h-11 py-0 text-center text-sm">
          {t.reach.codeNone}
        </ChoiceChip>
      </div>
      {withWord && (
        <div className="mt-2 grid max-w-[560px] gap-2">
          <Input
            aria-label={t.codeWords.title}
            value={word}
            maxLength={CODE_WORD_MAX}
            placeholder={t.codeWords.placeholder}
            onChange={(e) => setWord(e.target.value)}
            className="h-12 uppercase"
          />
          <label className="block">
            <span className="text-sm font-semibold">{t.codeWords.rewardLabel}</span>
            <Input
              aria-label={t.codeWords.rewardLabel}
              value={reward}
              maxLength={CODE_WORD_REWARD_MAX}
              placeholder={t.codeWords.rewardPlaceholder}
              disabled={!rewardPersistable}
              onChange={(e) => setReward(e.target.value.slice(0, CODE_WORD_REWARD_MAX))}
              className="mt-2 h-12"
            />
          </label>
        </div>
      )}

      <div className="mt-8 flex flex-col gap-2 sm:flex-row sm:items-center">
        <Button
          variant="hero"
          size="xl"
          className={`sm:w-auto ${cabinetCtaClass}`}
          disabled={busy || locked || uploadPct !== null || templates.length === 0}
          onClick={() => void build()}
        >
          {busy && <LoaderCircle className="animate-spin" aria-hidden="true" />}
          {count > 0 ? t.reach.build(count) : t.memes.cardButton}
        </Button>
        {!data.active && !locked && <span className="text-sm text-muted-foreground">{t.reach.demoLeft(max)}</span>}
      </div>
      {error && <p className="mt-3 text-sm text-destructive" role="alert">{error}</p>}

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
}: Omit<ViewProps, "data" | "onBuild" | "onUploadBacking" | "onDeleteBacking" | "onUploadTemplate"> & {
  niche: string | null;
  onQueued: () => void;
}) {
  const t = useT();
  const { lang } = useLang();
  const load = useServerFn(getReachStudio);
  const create = useServerFn(createReachBatches);
  const startUpload = useServerFn(startReachTemplateUpload);
  const finishUpload = useServerFn(finishReachTemplateUpload);
  const saveBacking = useServerFn(saveReachBacking);
  const removeBacking = useServerFn(deleteReachBacking);
  const [data, setData] = useState<ReachStudioData | null>(null);
  const [failed, setFailed] = useState(false);
  const userId = useRef<string | null>(null);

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
      onBuild={async ({ templateIds, auto, backing, codeWord: word, reward }) => {
        const res = await create({
          data: {
            templateIds,
            auto,
            backing: { path: backing.path, name: backing.name, size: backing.size, contentType: backing.contentType },
            ...(word ? { codeWord: word } : {}),
            ...(reward ? { codeWordReward: reward } : {}),
            niche: nicheId,
            lang,
          },
        });
        if (!res.ok) return { ok: false, error: res.error };
        onQueued();
        void reload();
        return { ok: true, count: res.ids.length };
      }}
      onUploadBacking={async (file, onProgress) => {
        if (!userId.current) {
          const { data: session } = await supabase.auth.getSession();
          userId.current = session.session?.user.id ?? null;
        }
        if (!userId.current) throw new Error("No session");
        const contentType = videoContentType(file) ?? "video/mp4";
        const path = `${userId.current}/${crypto.randomUUID()}-${safeFileName(file.name)}`;
        const upload = createVideoUpload({
          bucket: REACH_SOURCE_BUCKET,
          path,
          file,
          contentType,
          onProgress: (loaded, total) => onProgress(uploadPercent(loaded, total)),
        });
        await upload.start();
        const saved = { path, name: file.name.slice(0, 255), size: file.size, contentType };
        // Сохраняем в «Ваши подложки». Не вышло - подложка всё равно доступна сейчас
        // и сохранится при сборке охватного ролика.
        try {
          const res = await saveBacking({ data: saved });
          if (!res.ok) console.error("save backing failed", res.error);
        } catch (e) {
          console.error("save backing failed", e);
        }
        return { ...saved, url: URL.createObjectURL(file), lastUsedAt: null };
      }}
      onDeleteBacking={async (path) => {
        const res = await removeBacking({ data: { path } });
        return res.ok ? { ok: true } : { ok: false, error: res.error };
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
