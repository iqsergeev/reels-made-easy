import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from "react";
import { Download, LoaderCircle, Play, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import {
  CAPTION_MAX,
  calendarEditBlock,
  captionNeedsExpand,
  isCalendarReelEditable,
  syncCaptionWord,
  type CalendarEditBlock,
} from "@/lib/calendar-caption";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";
import { CODE_WORD_MAX, CODE_WORD_REWARD_MAX, optionalReward } from "@/lib/hook-text";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { calendarDeleteBlock } from "@/lib/calendar-reel-delete";
import { ReelPosterPreview } from "./ReelPosterPreview";
import { calendarReelChipClass } from "@/lib/calendar-reel-kind";

export type CalendarCaptionSaveResult =
  | {
      ok: true;
      caption: string;
      codeWord: string;
      reward?: string;
      captionSaved?: boolean;
      rewardSaved?: boolean;
      error?: "notReady";
    }
  | { ok: false; error: CalendarEditBlock | "save" | "notReady" };

export type CalendarDeleteResult = { ok: true } | { ok: false; error: "scheduled" | "notFound" | "delete" };

export function CalendarReelCard({
  item,
  nowMs,
  timeControl,
  captionPersistable = true,
  rewardPersistable = true,
  tone = "ty",
  onSave,
  onSaved,
  onDelete,
}: {
  item: CabinetCalendarItem;
  nowMs: number;
  /** Кнопка времени (слоты дня) — отдельное действие, клик не открывает редактор. */
  timeControl?: ReactNode;
  /** false — колонки caption ещё нет (до миграции 0017). */
  captionPersistable?: boolean;
  /** false — колонки code_word_reward ещё нет (до миграции 0018). */
  rewardPersistable?: boolean;
  tone?: "ty" | "vy";
  onSave: (p: { id: string; caption: string; codeWord: string; reward: string }) => Promise<CalendarCaptionSaveResult>;
  onSaved?: (p: { id: string; caption: string; codeWord: string; reward: string }) => void;
  /** Удалить ролик (строка и файл). Без него кнопки «Удалить» нет. */
  onDelete?: (id: string) => Promise<CalendarDeleteResult>;
}) {
  const t = useT();
  const past = Date.parse(item.scheduledFor) <= nowMs;
  const published = item.publishStatus === "published";
  const scheduled = item.publishStatus === "scheduled";
  const block = calendarEditBlock(item, nowMs);
  const editable = isCalendarReelEditable(item, nowMs);
  const canEditCaption = editable && captionPersistable;
  const canEditWord = editable;
  const canEditReward = editable && rewardPersistable;

  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [overflow, setOverflow] = useState(false);
  const [captionDraft, setCaptionDraft] = useState(item.caption);
  const [wordDraft, setWordDraft] = useState(item.codeWord);
  const [rewardDraft, setRewardDraft] = useState(item.reward ?? "");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const clampRef = useRef<HTMLDivElement>(null);
  const [watching, setWatching] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const deleteBlocked = calendarDeleteBlock(item.publishStatus);

  async function removeReel() {
    if (!onDelete) return;
    setDeleting(true);
    setDeleteError("");
    try {
      const res = await onDelete(item.id);
      if (!res.ok) {
        setDeleteError(res.error === "scheduled" ? t.calendar.deleteLockedScheduled : t.calendar.deleteError);
        setConfirmDelete(false);
      }
    } catch {
      setDeleteError(t.calendar.deleteError);
      setConfirmDelete(false);
    } finally {
      setDeleting(false);
    }
  }

  useEffect(() => {
    setCaptionDraft(item.caption);
    setWordDraft(item.codeWord);
    setRewardDraft(item.reward ?? "");
  }, [item.caption, item.codeWord, item.reward]);

  useLayoutEffect(() => {
    setExpanded(false);
    const el = clampRef.current;
    setOverflow(Boolean(el && el.scrollHeight > el.clientHeight + 1) || captionNeedsExpand(item.caption));
  }, [item.caption]);

  const lockedText =
    block === "published"
      ? t.calendar.captionLockedPublished
      : block === "scheduled"
        ? t.calendar.captionLockedScheduled
        : block === "past"
          ? t.calendar.captionLockedPast
          : null;

  function stop(e: MouseEvent) {
    e.stopPropagation();
  }

  function onWordChange(value: string) {
    const next = value.toUpperCase().replace(/[^\p{L}\p{N}]+/gu, "").slice(0, CODE_WORD_MAX);
    setCaptionDraft((c) =>
      syncCaptionWord(c, item.hook, wordDraft, next, item.lang, tone, rewardDraft, rewardDraft),
    );
    setWordDraft(next);
    setNotice(null);
  }

  function onRewardChange(value: string) {
    const next = value.slice(0, CODE_WORD_REWARD_MAX);
    setCaptionDraft((c) =>
      syncCaptionWord(c, item.hook, wordDraft, wordDraft, item.lang, tone, rewardDraft, next),
    );
    setRewardDraft(next);
    setNotice(null);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (!editable) return;
    if (!canEditCaption && !canEditWord) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await onSave({
        id: item.id,
        caption: canEditCaption ? captionDraft : item.caption,
        codeWord: wordDraft,
        reward: canEditReward ? optionalReward(rewardDraft) : (item.reward ?? ""),
      });
      if (!res.ok) {
        const text =
          res.error === "published"
            ? t.calendar.captionLockedPublished
            : res.error === "scheduled"
              ? t.calendar.captionLockedScheduled
              : res.error === "past"
                ? t.calendar.captionLockedPast
                : res.error === "notReady"
                  ? t.calendar.captionNotReady
                  : t.calendar.captionError;
        setNotice({ kind: "error", text });
        return;
      }
      setCaptionDraft(res.caption);
      setWordDraft(res.codeWord);
      setRewardDraft(res.reward ?? rewardDraft);
      onSaved?.({
        id: item.id,
        caption: res.caption,
        codeWord: res.codeWord,
        reward: res.reward ?? optionalReward(rewardDraft),
      });
      if (res.error === "notReady") {
        setNotice({ kind: "error", text: t.calendar.captionNotReady });
        return;
      }
      if (res.rewardSaved === false && optionalReward(rewardDraft)) {
        setNotice({ kind: "error", text: t.codeWords.rewardNotReady });
        return;
      }
      setNotice({ kind: "ok", text: t.calendar.captionSaved });
      setOpen(false);
    } catch {
      setNotice({ kind: "error", text: t.calendar.captionError });
    } finally {
      setBusy(false);
    }
  }

  const showToggle = overflow || expanded;

  return (
    <div
      className={cn(
        "flex cursor-pointer gap-3 rounded-lg border p-2",
        published || past ? "border-peach bg-accent" : "border-border bg-card",
      )}
      aria-expanded={open}
      onClick={() => {
        setOpen((v) => !v);
        setNotice(null);
      }}
    >
      <div className="relative aspect-[9/16] w-[72px] shrink-0 overflow-hidden rounded-md bg-muted" onClick={stop}>
        {item.url ? <ReelPosterPreview key={item.url} outputId={item.id} src={item.url} posterUrl={item.posterUrl} controls={false} /> : null}
      </div>
      <div className="min-w-0 flex-1 py-0.5">
        <div className="flex items-center justify-between gap-2">
          <div
            className={cn(
              "text-[13px] font-bold",
              published || past ? "text-brand" : "text-muted-foreground",
            )}
            onClick={stop}
          >
            {timeControl}
          </div>
          <span
            className={cn(
              "inline-flex shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold leading-none",
              calendarReelChipClass(item.kind),
            )}
          >
            {item.kind === "reach" ? t.calendar.typeReach : item.kind === "expert" ? t.calendar.typeExpert : t.calendar.typeRegular}
          </span>
        </div>
        <div className="mt-1 text-[13px] leading-snug text-foreground">{item.hook}</div>

        {!open && (
          <>
            {item.caption ? (
              <div className="mt-1.5">
                <div className="text-[11px] font-semibold text-muted-foreground">{t.calendar.captionLabel}</div>
                <div
                  ref={clampRef}
                  className={cn(
                    "mt-0.5 whitespace-pre-line text-[12px] leading-snug text-muted-foreground",
                    !expanded && "line-clamp-3",
                  )}
                >
                  {item.caption}
                </div>
                {showToggle && (
                  <button
                    type="button"
                    className="mt-0.5 text-[12px] font-semibold text-foreground underline underline-offset-2 hover:text-brand"
                    onClick={(e) => {
                      stop(e);
                      setExpanded((v) => !v);
                    }}
                  >
                    {expanded ? t.calendar.captionShowLess : t.calendar.captionShowMore}
                  </button>
                )}
              </div>
            ) : null}
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span
                className={
                  item.codeWord
                    ? "inline-flex w-fit rounded-full border border-border bg-muted/70 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-foreground"
                    : "inline-flex w-fit rounded-full border border-dashed border-border bg-muted/40 px-2 py-0.5 text-[11px] font-medium text-muted-foreground"
                }
              >
                {item.codeWord || t.calendar.codeWordNone}
              </span>
              {item.codeWord && item.reward ? (
                <span className="inline-flex w-fit rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[11px] font-medium text-foreground">
                  {item.reward}
                </span>
              ) : null}
            </div>
          </>
        )}

        {open && (
          <form className="mt-2 flex flex-col gap-2" onClick={stop} onSubmit={(e) => void submit(e)}>
            <label className="block">
              <span className="text-[11px] font-semibold text-muted-foreground">{t.calendar.captionLabel}</span>
              <Textarea
                value={captionDraft}
                maxLength={CAPTION_MAX}
                rows={4}
                disabled={!canEditCaption || busy}
                aria-label={t.calendar.captionLabel}
                onChange={(e) => {
                  setCaptionDraft(e.target.value.slice(0, CAPTION_MAX));
                  setNotice(null);
                }}
                className="mt-1 min-h-[96px] text-[13px]"
              />
            </label>
            <label className="block">
              <span className="text-[11px] font-semibold text-muted-foreground">{t.calendar.codeWordLabel}</span>
              <Input
                value={wordDraft}
                maxLength={CODE_WORD_MAX}
                disabled={!canEditWord || busy}
                aria-label={t.calendar.codeWordLabel}
                onChange={(e) => onWordChange(e.target.value)}
                className="mt-1 h-10 uppercase"
              />
            </label>
            {wordDraft ? (
              <label className="block">
                <span className="text-[11px] font-semibold text-muted-foreground">{t.calendar.rewardLabel}</span>
                <Input
                  value={rewardDraft}
                  maxLength={CODE_WORD_REWARD_MAX}
                  placeholder={t.codeWords.rewardPlaceholder}
                  disabled={!canEditReward || busy}
                  aria-label={t.calendar.rewardLabel}
                  onChange={(e) => onRewardChange(e.target.value)}
                  className="mt-1 h-10"
                />
              </label>
            ) : null}
            {lockedText && !editable && (
              <p className="text-[12px] text-muted-foreground">{lockedText}</p>
            )}
            {editable && !captionPersistable && (
              <p className="text-[12px] text-muted-foreground">{t.calendar.captionNotReady}</p>
            )}
            {editable && wordDraft && !rewardPersistable && (
              <p className="text-[12px] text-muted-foreground">{t.codeWords.rewardNotReady}</p>
            )}
            {notice && (
              <p role="alert" className={cn("text-[12px]", notice.kind === "ok" ? "text-brand" : "text-destructive")}>
                {notice.text}
              </p>
            )}
            {editable && (
              <Button type="submit" size="sm" className="self-start" disabled={busy}>
                {busy ? (
                  <>
                    <LoaderCircle className="size-4 animate-spin" />
                    {t.calendar.captionSaving}
                  </>
                ) : (
                  t.calendar.captionSave
                )}
              </Button>
            )}
          </form>
        )}

        {(published || scheduled) && (
          <div className="mt-1 text-[11px] font-semibold text-brand">
            {published ? t.calendar.published : t.calendar.scheduled}
          </div>
        )}

        {/* Смотреть, скачать и удалить ролик — здесь, в дне календаря. */}
        <div className="mt-2 flex flex-wrap items-center gap-1.5" onClick={stop}>
          {item.url && (
            <Button type="button" variant="outline" size="sm" className="h-8 px-2.5 text-[12px]" onClick={() => setWatching(true)}>
              <Play aria-hidden="true" /> {t.calendar.watch}
            </Button>
          )}
          {(item.downloadUrl || item.url) && (
            <Button asChild variant="outline" size="sm" className="h-8 px-2.5 text-[12px]">
              <a href={item.downloadUrl || item.url} download="reel.mp4" target="_blank" rel="noreferrer">
                <Download aria-hidden="true" /> {t.calendar.download}
              </a>
            </Button>
          )}
          {onDelete && !deleteBlocked && !confirmDelete && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 px-2.5 text-[12px] text-muted-foreground hover:text-destructive"
              onClick={() => {
                setConfirmDelete(true);
                setDeleteError("");
              }}
            >
              <Trash2 aria-hidden="true" /> {t.calendar.delete}
            </Button>
          )}
        </div>
        {confirmDelete && (
          <div className="mt-2 rounded-md border border-border bg-muted/40 p-2" onClick={stop} role="group">
            <p className="text-[12px] leading-snug text-foreground">{t.calendar.deleteConfirm}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Button
                type="button"
                variant="destructive"
                size="sm"
                className="h-8 px-2.5 text-[12px]"
                disabled={deleting}
                onClick={() => void removeReel()}
              >
                {deleting && <LoaderCircle className="size-4 animate-spin" />}
                {t.calendar.deleteYes}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 px-2.5 text-[12px]"
                disabled={deleting}
                onClick={() => setConfirmDelete(false)}
              >
                {t.calendar.deleteNo}
              </Button>
            </div>
          </div>
        )}
        {deleteError && (
          <p role="alert" className="mt-1.5 text-[12px] text-destructive" onClick={stop}>
            {deleteError}
          </p>
        )}
      </div>

      {item.url && (
        <div className="contents" onClick={stop}>
        <Dialog open={watching} onOpenChange={setWatching}>
          <DialogContent
            className="w-[min(92vw,380px)] max-w-none gap-3 p-3 pt-10"
            onClick={stop}
            aria-describedby={undefined}
          >
            <DialogTitle className="sr-only">{t.calendar.watch}</DialogTitle>
            <div className="aspect-[9/16] max-h-[78vh] w-full overflow-hidden rounded-md bg-black">
              {watching && <ReelPosterPreview outputId={item.id} src={item.url} posterUrl={item.posterUrl} />}
            </div>
          </DialogContent>
        </Dialog>
        </div>
      )}
    </div>
  );
}

