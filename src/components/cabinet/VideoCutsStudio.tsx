import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Copy, Download, LoaderCircle, Lock, Scissors, Trash2 } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useT } from "@/lib/cabinet-i18n";
import { ProfileGate } from "./ProfileGate";
import { CUT_CAPTION_MAX, formatClipTime, parseYoutubeId } from "@/lib/video-cuts";
import {
  deleteVideoCut,
  listVideoCuts,
  saveVideoCutClip,
  startVideoCut,
  type VideoCutClip,
  type VideoCutJob,
} from "@/lib/video-cuts.functions";

const POLL_MS = 8000;

/**
 * «Нарезка видео»: ссылка на YouTube → воркер режет 3-5 клипов 1080×1920 → человек
 * смотрит, правит подписи, отмечает нужные и скачивает. Ничего не публикуется само.
 */
export function VideoCutsStudio({
  locked = false,
  onOpenPlan,
}: { locked?: boolean; onOpenPlan?: () => void } = {}) {
  if (locked) return <VideoCutsLocked onOpenPlan={onOpenPlan} />;
  return <VideoCutsWork />;
}

/**
 * Без подписки: вкладка видна, но работать нельзя - поле выключено, кнопка ведёт к тарифам
 * (как DemoPaywall: ProfileGate → «Подписка»). Сервер всё равно отказывает (subscription_required).
 */
function VideoCutsLocked({ onOpenPlan }: { onOpenPlan?: (() => void) | undefined }) {
  const t = useT();
  return (
    <section
      aria-label={t.videoCuts.title}
      className="max-w-[760px]"
      data-testid="video-cuts-locked"
    >
      <div className="rounded-lg border border-border bg-card p-4">
        <div className="flex items-center gap-2">
          <Lock className="size-4 text-muted-foreground" aria-hidden="true" />
          <h2 className="text-[18px] font-semibold leading-tight">{t.videoCuts.lockedTitle}</h2>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {t.videoCuts.lockedBody}
        </p>
        <fieldset disabled className="mt-4 opacity-60" aria-hidden="true">
          <label htmlFor="video-cut-url-locked" className="text-sm font-semibold">
            {t.videoCuts.urlLabel}
          </label>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <Input
              id="video-cut-url-locked"
              type="url"
              placeholder={t.videoCuts.urlPlaceholder}
              className="h-11 flex-1"
              tabIndex={-1}
              readOnly
            />
            <Button type="button" className="h-11 sm:w-auto" tabIndex={-1}>
              <Scissors className="size-4" aria-hidden="true" />
              {t.videoCuts.start}
            </Button>
          </div>
        </fieldset>
      </div>
      {onOpenPlan && (
        <ProfileGate
          className="mt-4"
          tone="accent"
          text={t.videoCuts.lockedGate}
          action={t.profile.toPlan}
          onAction={onOpenPlan}
        />
      )}
    </section>
  );
}

function VideoCutsWork() {
  const t = useT();
  const start = useServerFn(startVideoCut);
  const list = useServerFn(listVideoCuts);
  const [url, setUrl] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [jobs, setJobs] = useState<VideoCutJob[] | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await list();
      setJobs(res.jobs);
    } catch (e) {
      console.error("video cuts load failed", e);
      setJobs((j) => j ?? []);
    }
  }, [list]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const active = jobs?.some((j) => j.status === "queued" || j.status === "processing") ?? false;
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => void refresh(), POLL_MS);
    return () => window.clearInterval(id);
  }, [active, refresh]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!parseYoutubeId(url)) {
      setError(t.videoCuts.errInvalid);
      return;
    }
    setSending(true);
    try {
      const res = await start({ data: { url } });
      if (res.ok) {
        setUrl("");
        await refresh();
      } else {
        setError(
          res.error === "invalid_url"
            ? t.videoCuts.errInvalid
            : res.error === "busy"
              ? t.videoCuts.errBusy
              : res.error === "daily_limit"
                ? t.videoCuts.errDaily
                : res.error === "subscription_required"
                  ? t.videoCuts.errPaid
                  : t.videoCuts.errSave,
        );
      }
    } catch {
      setError(t.videoCuts.errSave);
    } finally {
      setSending(false);
    }
  };

  const [latest, ...older] = jobs ?? [];

  return (
    <section aria-label={t.videoCuts.title} className="max-w-[980px]">
      <form
        onSubmit={(e) => void submit(e)}
        className="max-w-[760px] rounded-lg border border-border bg-card p-4"
      >
        <label htmlFor="video-cut-url" className="text-sm font-semibold">
          {t.videoCuts.urlLabel}
        </label>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
          <Input
            id="video-cut-url"
            type="url"
            inputMode="url"
            autoComplete="off"
            placeholder={t.videoCuts.urlPlaceholder}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            className="h-11 flex-1"
            aria-invalid={Boolean(error)}
          />
          <Button type="submit" className="h-11 sm:w-auto" disabled={sending || !url.trim()}>
            {sending ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Scissors className="size-4" aria-hidden="true" />
            )}
            {sending ? t.videoCuts.starting : t.videoCuts.start}
          </Button>
        </div>
        {error && (
          <p role="alert" className="mt-2 text-[13px] text-destructive">
            {error}
          </p>
        )}
        <p className="mt-3 text-[12px] leading-snug text-muted-foreground">{t.videoCuts.rights}</p>
      </form>

      {jobs === null && (
        <div className="mt-6 flex items-center gap-2 text-sm text-muted-foreground">
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
        </div>
      )}
      {jobs && jobs.length === 0 && (
        <p className="mt-6 text-sm text-muted-foreground">{t.videoCuts.empty}</p>
      )}
      {latest && <CutJobCard key={latest.id} job={latest} onChanged={refresh} />}
      {older.length > 0 && (
        <>
          <h3 className="mt-10 text-[17px] font-semibold">{t.videoCuts.history}</h3>
          {older.map((job) => (
            <CutJobCard key={job.id} job={job} onChanged={refresh} compact />
          ))}
        </>
      )}
    </section>
  );
}

function CutJobCard({
  job,
  onChanged,
  compact = false,
}: {
  job: VideoCutJob;
  onChanged: () => Promise<void>;
  compact?: boolean;
}) {
  const t = useT();
  const remove = useServerFn(deleteVideoCut);
  const [clips, setClips] = useState<VideoCutClip[]>(job.clips);
  const [open, setOpen] = useState(!compact);
  const [confirm, setConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  useEffect(() => setClips(job.clips), [job.clips]);

  const picked = clips.filter((c) => c.selected);
  const title = job.title || job.sourceUrl;

  const downloadPicked = async () => {
    for (const c of picked) {
      const href = c.downloadUrl || c.url;
      if (!href) continue;
      const a = document.createElement("a");
      a.href = href;
      a.download = `clip-${c.sequence}.mp4`;
      a.rel = "noreferrer";
      document.body.appendChild(a);
      a.click();
      a.remove();
      await new Promise((r) => setTimeout(r, 700));
    }
  };

  const doDelete = async () => {
    setDeleting(true);
    try {
      await remove({ data: { jobId: job.id } });
      await onChanged();
    } finally {
      setDeleting(false);
      setConfirm(false);
    }
  };

  return (
    <article
      className="mt-6 rounded-lg border border-border bg-card p-4"
      data-testid="video-cut-job"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[12px] text-muted-foreground">{t.videoCuts.source}</p>
          <a
            href={job.sourceUrl}
            target="_blank"
            rel="noreferrer"
            className="block break-words text-[15px] font-semibold leading-snug hover:underline"
          >
            {title}
          </a>
        </div>
        <div className="flex items-center gap-1.5">
          {compact && job.status === "ready" && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 px-2.5 text-[12px]"
              onClick={() => setOpen((v) => !v)}
            >
              {t.videoCuts.clipsToggle(clips.length)}
            </Button>
          )}
          {job.status !== "processing" && !confirm && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 px-2.5 text-[12px] text-muted-foreground hover:text-destructive"
              onClick={() => setConfirm(true)}
            >
              <Trash2 aria-hidden="true" /> {t.videoCuts.delete}
            </Button>
          )}
        </div>
      </div>
      {confirm && (
        <div className="mt-3 rounded-md border border-border bg-muted/40 p-2" role="group">
          <p className="text-[12px] leading-snug">{t.videoCuts.deleteConfirm}</p>
          <div className="mt-2 flex gap-1.5">
            <Button
              type="button"
              variant="destructive"
              size="sm"
              className="h-8 px-2.5 text-[12px]"
              disabled={deleting}
              onClick={() => void doDelete()}
            >
              {deleting && <LoaderCircle className="size-4 animate-spin" />}
              {t.videoCuts.deleteYes}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 px-2.5 text-[12px]"
              onClick={() => setConfirm(false)}
            >
              {t.videoCuts.deleteNo}
            </Button>
          </div>
        </div>
      )}

      {(job.status === "queued" || job.status === "processing") && (
        <p className="mt-4 flex items-center gap-2 text-sm text-muted-foreground" role="status">
          <LoaderCircle className="size-4 shrink-0 animate-spin" aria-hidden="true" />
          {job.status === "queued" ? t.videoCuts.queued : t.videoCuts.processing}
        </p>
      )}
      {job.status === "failed" && (
        <div
          className="mt-4 rounded-md border border-destructive/30 bg-destructive/5 p-3"
          role="alert"
        >
          <p className="text-sm font-semibold">{t.videoCuts.failed}</p>
          <p className="mt-1 text-[13px] text-muted-foreground">
            {t.videoCuts.fail[(job.failCode ?? "other") as keyof typeof t.videoCuts.fail] ??
              t.videoCuts.fail.other}
          </p>
        </div>
      )}

      {job.status === "ready" && open && (
        <>
          <p className="mt-3 text-[13px] leading-snug text-muted-foreground">
            {t.videoCuts.review}
          </p>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {clips.map((clip) => (
              <CutClipCard
                key={clip.id}
                clip={clip}
                onChange={(next) =>
                  setClips((list) => list.map((c) => (c.id === next.id ? next : c)))
                }
              />
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <p className="text-[13px] text-muted-foreground">
              {t.videoCuts.selected(picked.length, clips.length)}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={picked.length === 0}
              onClick={() => void downloadPicked()}
            >
              <Download aria-hidden="true" /> {t.videoCuts.downloadSelected(picked.length)}
            </Button>
          </div>
        </>
      )}
    </article>
  );
}

function CutClipCard({
  clip,
  onChange,
}: {
  clip: VideoCutClip;
  onChange: (clip: VideoCutClip) => void;
}) {
  const t = useT();
  const save = useServerFn(saveVideoCutClip);
  const [draft, setDraft] = useState(clip.caption);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<number | null>(null);
  useEffect(() => setDraft(clip.caption), [clip.caption]);
  useEffect(
    () => () => {
      if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
    },
    [],
  );

  const dirty = draft.trim() !== clip.caption.trim();

  const saveCaption = async () => {
    setState("saving");
    try {
      const res = await save({ data: { clipId: clip.id, caption: draft } });
      if (res.ok) {
        onChange({ ...clip, caption: res.caption });
        setState("saved");
      } else setState("error");
    } catch {
      setState("error");
    }
  };

  const toggle = async (selected: boolean) => {
    onChange({ ...clip, selected });
    try {
      const res = await save({ data: { clipId: clip.id, selected } });
      if (!res.ok) onChange({ ...clip, selected: !selected });
    } catch {
      onChange({ ...clip, selected: !selected });
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(draft);
      setCopied(true);
      if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
      copiedTimer.current = window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const id = `cut-clip-${clip.id}`;
  return (
    <div
      className="flex flex-col rounded-lg border border-border bg-background p-3"
      data-testid="video-cut-clip"
    >
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={`${id}-pick`}
          className="flex cursor-pointer items-center gap-2 text-[13px] font-semibold"
        >
          <Checkbox
            id={`${id}-pick`}
            checked={clip.selected}
            onCheckedChange={(v) => void toggle(v === true)}
          />
          {t.videoCuts.clip(clip.sequence)}
        </label>
        <span className="text-[12px] text-muted-foreground">
          {t.videoCuts.range(formatClipTime(clip.startSec), formatClipTime(clip.endSec))}
        </span>
      </div>
      <div className="mx-auto mt-2 aspect-[9/16] w-full max-w-[260px] overflow-hidden rounded-md bg-black">
        {clip.url && (
          <video
            src={`${clip.url}#t=0.5`}
            controls
            playsInline
            preload="metadata"
            className="size-full object-contain"
          />
        )}
      </div>
      <label
        htmlFor={`${id}-caption`}
        className="mt-3 text-[12px] font-semibold text-muted-foreground"
      >
        {t.videoCuts.caption}
      </label>
      <Textarea
        id={`${id}-caption`}
        value={draft}
        maxLength={CUT_CAPTION_MAX}
        rows={5}
        onChange={(e) => {
          setDraft(e.target.value);
          setState("idle");
        }}
        className="mt-1 text-[13px] leading-snug"
      />
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <Button
          type="button"
          size="sm"
          className="h-8 px-2.5 text-[12px]"
          disabled={!dirty || state === "saving" || !draft.trim()}
          onClick={() => void saveCaption()}
        >
          {state === "saving" && <LoaderCircle className="size-4 animate-spin" />}
          {t.videoCuts.save}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 px-2.5 text-[12px]"
          onClick={() => void copy()}
        >
          {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}{" "}
          {copied ? t.videoCuts.copied : t.videoCuts.copy}
        </Button>
        {(clip.downloadUrl || clip.url) && (
          <Button asChild variant="outline" size="sm" className="h-8 px-2.5 text-[12px]">
            <a
              href={clip.downloadUrl || clip.url || undefined}
              download={`clip-${clip.sequence}.mp4`}
              target="_blank"
              rel="noreferrer"
            >
              <Download aria-hidden="true" /> {t.videoCuts.download}
            </a>
          </Button>
        )}
      </div>
      {state === "saved" && !dirty && (
        <p className="mt-1 text-[12px] text-muted-foreground">{t.videoCuts.saved}</p>
      )}
      {state === "error" && (
        <p role="alert" className="mt-1 text-[12px] text-destructive">
          {t.videoCuts.saveError}
        </p>
      )}
    </div>
  );
}
