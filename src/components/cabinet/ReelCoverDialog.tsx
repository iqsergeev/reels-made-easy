import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { ImagePlus, LoaderCircle, Sparkles, Trash2, Upload } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import { useLang } from "@/lib/i18n";
import { resolveBrowserStorageUrl } from "@/integrations/supabase/browser-url";
import {
  COVER_ALLOWED_MIME,
  COVER_MAX_BYTES,
  COVER_PROMPT_MAX,
  buildDefaultCoverPrompt,
} from "@/lib/reel-cover";


export type CoverActionResult =
  | { ok: true; coverUrl: string }
  | { ok: false; error: "invalid_file" | "not_found" | "not_ready" | "save" | "unavailable" | "busy" | "failed" | "timeout" };

export type CoverRemoveResult =
  | { ok: true }
  | { ok: false; error: "not_found" | "not_ready" | "save" };

export type ReelCoverDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  outputId: string;
  caption?: string;
  hook?: string;
  coverUrl?: string;
  onChanged: (nextCoverUrl: string) => void;
  /** Переопределения для тестов и изолированного предпросмотра. */
  uploadFn?: (input: { outputId: string; dataUrl: string }) => Promise<CoverActionResult>;
  generateFn?: (input: { outputId: string; prompt: string }) => Promise<CoverActionResult>;
  removeFn?: (input: { outputId: string }) => Promise<CoverRemoveResult>;
};

type CoverTab = "upload" | "ai";

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("read failed"));
    };
    reader.onerror = () => reject(reader.error ?? new Error("read failed"));
    reader.readAsDataURL(file);
  });
}

export function ReelCoverDialog({
  open,
  onOpenChange,
  outputId,
  caption,
  hook,
  coverUrl,
  onChanged,
  uploadFn,
  generateFn,
  removeFn,
}: ReelCoverDialogProps) {
  const t = useT();

  const [tab, setTab] = useState<CoverTab>("upload");
  const [prompt, setPrompt] = useState(() => buildDefaultCoverPrompt(caption, hook));
  const [busy, setBusy] = useState<"upload" | "ai" | "remove" | null>(null);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setNotice(null);
    setPrompt((prev) => (prev.trim() ? prev : buildDefaultCoverPrompt(caption, hook)));
  }, [open, caption, hook]);

  const { lang } = useLang();
  function errorText(code: string): string {
    if (code === "invalid_file") return t.calendar.coverErrorInvalid;
    if (code === "unavailable") return t.calendar.coverErrorUnavailable;
    if (code === "busy") return t.calendar.coverErrorBusy;
    if (code === "not_ready") return t.calendar.coverErrorNotReady;
    if (code === "no_credits") return lang === "en" ? "Not enough credits for this generation." : "Не хватает кредитов для генерации.";
    if (code === "failed" || code === "timeout") return t.calendar.coverErrorFailed;
    return t.calendar.coverErrorSave;
  }

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const allowed = COVER_ALLOWED_MIME as readonly string[];
    if (!allowed.includes(file.type) || file.size > COVER_MAX_BYTES || file.size < 200) {
      setNotice({ kind: "error", text: t.calendar.coverErrorInvalid });
      return;
    }
    setBusy("upload");
    setNotice(null);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const res = uploadFn
        ? await uploadFn({ outputId, dataUrl })
        : await import("@/lib/reel-cover.functions").then(({ uploadReelCover }) =>
            uploadReelCover({ data: { outputId, dataUrl } }),
          );
      if (!res.ok) {
        setNotice({ kind: "error", text: errorText(res.error) });
        return;
      }
      onChanged(res.coverUrl);
      setNotice({ kind: "ok", text: t.calendar.coverSaved });
    } catch {
      setNotice({ kind: "error", text: t.calendar.coverErrorSave });
    } finally {
      setBusy(null);
    }
  }

  async function handleGenerate() {
    const clean = prompt.trim();
    if (clean.length < 3 || busy) return;
    setBusy("ai");
    setNotice(null);
    try {
      const res = generateFn
        ? await generateFn({ outputId, prompt: clean })
        : await import("@/lib/reel-cover.functions").then(({ generateReelCover }) =>
            generateReelCover({ data: { outputId, prompt: clean } }),
          );
      if (!res.ok) {
        setNotice({ kind: "error", text: errorText(res.error) });
        return;
      }
      onChanged(res.coverUrl);
      setNotice({ kind: "ok", text: t.calendar.coverSaved });
    } catch {
      setNotice({ kind: "error", text: t.calendar.coverErrorFailed });
    } finally {
      setBusy(null);
    }
  }

  async function handleRemove() {
    if (!coverUrl || busy) return;
    setBusy("remove");
    setNotice(null);
    try {
      const res = removeFn
        ? await removeFn({ outputId })
        : await import("@/lib/reel-cover.functions").then(({ removeReelCover }) =>
            removeReelCover({ data: { outputId } }),
          );
      if (!res.ok) {
        setNotice({ kind: "error", text: errorText(res.error) });
        return;
      }
      onChanged("");
      setNotice({ kind: "ok", text: t.calendar.coverRemoved });
    } catch {
      setNotice({ kind: "error", text: t.calendar.coverErrorSave });
    } finally {
      setBusy(null);
    }
  }

  const resolvedCover = coverUrl ? resolveBrowserStorageUrl(coverUrl) : "";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="w-[calc(100%-24px)] max-w-[calc(100%-24px)] sm:max-w-[540px] max-h-[90dvh] overflow-x-hidden overflow-y-auto gap-4 rounded-2xl border border-border bg-card p-4 sm:p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="space-y-1 pr-6">
          <DialogTitle className="text-[16px] font-semibold tracking-tight text-foreground">
            {t.calendar.coverDialogTitle}
          </DialogTitle>
          <DialogDescription className="text-[13px] leading-snug text-muted-foreground">
            {t.calendar.coverDialogSubtitle}
          </DialogDescription>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[136px_minmax(0,1fr)] sm:items-start">
          {/* Превью обложки 9:16 */}
          <div className="mx-auto flex w-[136px] shrink-0 flex-col items-center gap-1.5 sm:mx-0">
            <div className="relative aspect-[9/16] w-full overflow-hidden rounded-xl border border-border bg-black">
              {resolvedCover ? (
                <img
                  src={resolvedCover}
                  alt={t.calendar.coverBadge}
                  className="size-full object-contain"
                  data-testid="cover-dialog-preview"
                />
              ) : (
                <div className="flex size-full flex-col items-center justify-center gap-1.5 px-3 text-center text-muted-foreground">
                  <ImagePlus className="size-5 opacity-70" aria-hidden="true" />
                  <span className="text-[11px] leading-tight">{t.calendar.coverEmptyPreview}</span>
                </div>
              )}
              {busy === "upload" || busy === "ai" ? (
                <div className="absolute inset-0 flex items-center justify-center bg-black/65">
                  <LoaderCircle className="size-5 animate-spin text-foreground" aria-hidden="true" />
                </div>
              ) : null}
            </div>
            <span className="text-[11px] font-medium text-muted-foreground">
              {resolvedCover ? t.calendar.coverBadge : "9:16"}
            </span>
          </div>

          {/* Выбор способа: загрузить или сгенерировать с ИИ */}
          <div className="flex min-w-0 flex-col gap-3">
            <div
              role="tablist"
              aria-label={t.calendar.coverDialogTitle}
              className="grid grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] gap-1 rounded-xl border border-border bg-muted/60 p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={tab === "upload"}
                onClick={() => {
                  setTab("upload");
                  setNotice(null);
                }}
                className={cn(
                  "inline-flex h-8 items-center justify-center gap-1.5 rounded-lg px-2 text-[12px] font-medium transition-colors",
                  tab === "upload"
                    ? "bg-[var(--pill)] text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Upload className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{t.calendar.coverTabUpload}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "ai"}
                onClick={() => {
                  setTab("ai");
                  setNotice(null);
                }}
                className={cn(
                  "inline-flex h-8 items-center justify-center gap-1.5 rounded-lg px-2 text-[12px] font-medium transition-colors",
                  tab === "ai"
                    ? "bg-[var(--pill)] text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Sparkles className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{t.calendar.coverTabAi}</span>
              </button>
            </div>

            {tab === "upload" ? (
              <div className="flex flex-col gap-2.5">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  aria-label={t.calendar.coverUploadPick}
                  onChange={(e) => void handleFileChange(e)}
                />
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => fileRef.current?.click()}
                  className="flex min-h-[124px] w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-background/60 px-4 py-5 text-center transition-colors hover:border-foreground/35 hover:bg-muted/40 disabled:opacity-60"
                >
                  {busy === "upload" ? (
                    <>
                      <LoaderCircle className="size-5 animate-spin text-foreground" aria-hidden="true" />
                      <span className="text-[13px] font-medium text-foreground">{t.calendar.coverUploadBusy}</span>
                    </>
                  ) : (
                    <>
                      <span className="flex size-9 items-center justify-center rounded-full border border-border bg-[var(--pill)] text-foreground">
                        <Upload className="size-4" aria-hidden="true" />
                      </span>
                      <span className="text-[13px] font-medium text-foreground">{t.calendar.coverUploadPick}</span>
                      <span className="text-[11px] text-muted-foreground">{t.calendar.coverUploadHint}</span>
                    </>
                  )}
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-2.5">
                <label className="block space-y-1">
                  <span className="text-[12px] font-medium text-muted-foreground">{t.calendar.coverPromptLabel}</span>
                  <Textarea
                    value={prompt}
                    maxLength={COVER_PROMPT_MAX}
                    rows={4}
                    disabled={busy !== null}
                    placeholder={t.calendar.coverPromptPlaceholder}
                    onChange={(e) => {
                      setPrompt(e.target.value.slice(0, COVER_PROMPT_MAX));
                      setNotice(null);
                    }}
                    className="min-h-[96px] resize-none border-border bg-background text-[13px] text-foreground placeholder:text-muted-foreground"
                  />
                </label>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-muted-foreground">{t.calendar.coverPromptHint}</span>
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy !== null || prompt.trim().length < 3}
                    onClick={() => void handleGenerate()}
                    className="h-9 rounded-full px-3.5 text-[12px] font-semibold"
                  >
                    {busy === "ai" ? (
                      <>
                        <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                        {t.calendar.coverGenerating}
                      </>
                    ) : (
                      <>
                        <Sparkles className="size-3.5" aria-hidden="true" />
                        {t.calendar.coverGenerate}
                      </>
                    )}
                  </Button>
                </div>
              </div>
            )}

            {notice ? (
              <p
                role="alert"
                className={cn(
                  "text-[12px] leading-snug",
                  notice.kind === "error" ? "text-destructive" : "text-foreground",
                )}
              >
                {notice.text}
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
          {resolvedCover ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy !== null}
              onClick={() => void handleRemove()}
              className="h-8 rounded-full border-border px-3 text-[12px] text-muted-foreground hover:text-foreground"
            >
              {busy === "remove" ? (
                <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Trash2 className="size-3.5" aria-hidden="true" />
              )}
              {busy === "remove" ? t.calendar.coverRemoving : t.calendar.coverRemove}
            </Button>
          ) : (
            <span />
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="h-8 rounded-full border-border px-4 text-[12px] font-medium"
          >
            {t.calendar.coverDone}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
