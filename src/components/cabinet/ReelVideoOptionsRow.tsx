import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useT } from "@/lib/cabinet-i18n";
import type { VideoOptions } from "@/lib/video-mode";
import { VideoOptionsPicker, useVideoSummary } from "./VideoOptionsPicker";

export type SaveReelVideoOptions = (p: {
  data: { outputId: string; options: VideoOptions | null };
}) => Promise<{ ok: true; options: VideoOptions | null } | { ok: false; error: string }>;

/**
 * «Как выложить» одного ролика в «Медиаплане»: режим выхода и музыка (T-80). Раньше это было в «Цехе»,
 * теперь «Цех» - только редактор, а всё про публикацию - здесь. Пока ролик не ушёл в очередь сети.
 */
export function ReelVideoOptionsRow({
  outputId,
  options,
  editable,
  save,
  onSaved,
  originalSound = false,
}: {
  outputId: string;
  options: VideoOptions | null;
  editable: boolean;
  /** setReelVideoOptions. Без него строка только показывает выбор. */
  save?: SaveReelVideoOptions | undefined;
  onSaved?: ((id: string, options: VideoOptions | null) => void) | undefined;
  /** Загруженный MP4 со своим звуком: показываем только режим выхода, без трендовой музыки. */
  originalSound?: boolean;
}) {
  const t = useT();
  const v = t.videoOptions;
  const [own, setOwn] = useState<VideoOptions | null>(options);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState(false);
  const summary = useVideoSummary(own, originalSound);

  async function change(next: VideoOptions) {
    if (!save) return;
    const prev = own;
    setOwn(next);
    setError(false);
    try {
      const res = await save({ data: { outputId, options: next } });
      if (!res.ok) throw new Error(res.error);
      onSaved?.(outputId, res.options);
    } catch {
      setOwn(prev);
      setError(true);
    }
  }

  return (
    <div className="flex min-w-0 max-w-full flex-wrap items-center gap-x-2 gap-y-1" data-testid="reel-video-options">
      <span className="min-w-0 max-w-full whitespace-normal break-words text-[12px] [overflow-wrap:anywhere] text-muted-foreground">
        <span className="font-semibold text-foreground">{v.cardTitle}:</span> {summary}
      </span>
      {editable && save && (
        <button
          type="button"
          className="inline-flex min-h-11 items-center rounded-lg px-1 text-[13px] font-semibold underline underline-offset-2"
          aria-expanded={open}
          onClick={() => setOpen(true)}
          data-testid="reel-video-options-toggle"
        >
          {v.change}
        </button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className="max-h-[88dvh] w-[min(94vw,460px)] max-w-none gap-3 overflow-y-auto p-4 pt-10"
          aria-describedby={undefined}
          data-testid="reel-video-options-dialog"
        >
          <DialogTitle className="text-[18px]">{v.cardTitle}</DialogTitle>
          <VideoOptionsPicker own={own} onChange={(next) => void change(next)} idPrefix={`plan-${outputId}`} />
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {v.saveError}
            </p>
          )}
          <Button type="button" variant="hero" className="h-12 w-full rounded-xl" onClick={() => setOpen(false)}>
            {v.done}
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
