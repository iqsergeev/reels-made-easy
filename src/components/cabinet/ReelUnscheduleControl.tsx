import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

export type UnscheduleReel = (p: {
  data: { outputId: string };
}) => Promise<{ ok: true } | { ok: false; error: string }>;

/**
 * «Убрать из плана» у запланированного загруженного MP4 в «Медиаплане» (1.673):
 * отменяет отложенную публикацию и снимает ролик с плана. Файл остаётся в «Моём контенте».
 */
export function ReelUnscheduleControl({
  outputId,
  en,
  unschedule,
  onUnscheduled,
}: {
  outputId: string;
  en: boolean;
  unschedule: UnscheduleReel;
  onUnscheduled?: ((id: string) => void) | undefined;
}) {
  const tr = (ru: string, eng: string) => (en ? eng : ru);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function confirm() {
    setBusy(true);
    setError("");
    try {
      const res = await unschedule({ data: { outputId } });
      if (!res.ok) {
        setError(
          res.error === "locked"
            ? tr(
                "Ролик уже выходит или вышел, убрать его из плана нельзя.",
                "This video is publishing or published.",
              )
            : res.error === "publish"
              ? tr(
                  "Не получилось отменить отложенную публикацию. Ролик остался в плане, попробуй ещё раз.",
                  "Could not cancel the scheduled publication. The video stays in the plan, try again.",
                )
              : tr(
                  "Не получилось убрать из плана. Попробуй ещё раз.",
                  "Could not remove from plan. Try again.",
                ),
        );
        return;
      }
      setOpen(false);
      if (onUnscheduled) onUnscheduled(outputId);
      else window.location.reload();
    } catch {
      setError(
        tr(
          "Не получилось убрать из плана. Попробуй ещё раз.",
          "Could not remove from plan. Try again.",
        ),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="inline-flex min-h-11 items-center self-start rounded-lg px-1 text-[13px] font-semibold underline underline-offset-2"
        onClick={() => {
          setError("");
          setOpen(true);
        }}
        data-testid="reel-unschedule-open"
      >
        {tr("Убрать из плана", "Remove from plan")}
      </button>
      <Dialog
        open={open}
        onOpenChange={(v) => {
          if (!busy) setOpen(v);
        }}
      >
        <DialogContent
          className="max-h-[88dvh] w-[min(94vw,420px)] max-w-none gap-3 overflow-y-auto p-4 pt-10"
          aria-describedby={undefined}
          data-testid="reel-unschedule-dialog"
        >
          <DialogTitle className="text-[18px]">
            {tr("Убрать ролик из плана?", "Remove this video from the plan?")}
          </DialogTitle>
          <p className="text-[13px] text-muted-foreground">
            {tr(
              "Отложенная публикация отменится, ролик уйдёт из медиаплана. Сам файл останется в «Моём контенте».",
              "The scheduled publication will be cancelled and the video will leave the media plan. The file stays in My content.",
            )}
          </p>
          {error && (
            <p role="alert" className="text-sm text-foreground">
              {error}
            </p>
          )}
          <div className="flex flex-col gap-2">
            <Button
              type="button"
              className="h-12 w-full rounded-xl"
              disabled={busy}
              onClick={() => void confirm()}
              data-testid="reel-unschedule-confirm"
            >
              {busy ? tr("Убираю…", "Removing…") : tr("Убрать из плана", "Remove from plan")}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-12 w-full rounded-xl"
              disabled={busy}
              onClick={() => setOpen(false)}
            >
              {tr("Отмена", "Cancel")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
