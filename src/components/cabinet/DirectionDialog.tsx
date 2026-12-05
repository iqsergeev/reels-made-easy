import { Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { NicheFields, useNicheCard } from "./NicheForm";
import type { DirectionCard } from "@/lib/direction-card";

export type DirectionDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** После успешного сохранения - свежая карточка: кабинет обновляет свой бриф. */
  onSaved?: (card: DirectionCard) => void;
};

/**
 * Окно «Ниша» (из строки в «Цеху»): те же поля, что на странице «Ниша» (NicheForm), без выбора из списка.
 * На телефоне - лист снизу, на компьютере - окно по центру; прокрутка внутри, без горизонтального скролла.
 * Само меню «Ниша» открывает страницу, а не это окно.
 */
export function DirectionDialog({ open, onOpenChange, onSaved }: DirectionDialogProps) {
  const { s, form, identityAvailable, loadFailed, saving, patch, patchUnpack, retry, submit } = useNicheCard(open, onSaved);

  return (
    <Dialog open={open} onOpenChange={(v) => !saving && onOpenChange(v)}>
      <DialogContent
        data-testid="direction-dialog"
        // На телефоне не открываем клавиатуру сразу: фокус на самом окне, поля - по нажатию.
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement | null)?.focus();
        }}
        className="flex max-h-[min(92dvh,860px)] w-[min(calc(100vw-1.5rem),640px)] max-w-none flex-col gap-0 overflow-hidden p-0 max-sm:bottom-0 max-sm:left-0 max-sm:top-auto max-sm:max-h-[92dvh] max-sm:w-full max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none max-sm:rounded-t-2xl max-sm:border-x-0 max-sm:border-b-0 max-sm:pb-[env(safe-area-inset-bottom)]"
      >
        <div className="shrink-0 border-b border-border px-4 pb-3 pt-4 sm:px-6 sm:pt-5">
          <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-muted sm:hidden" aria-hidden="true" />
          <DialogTitle className="pr-8 text-[19px] font-semibold leading-tight">{s.title}</DialogTitle>
          <DialogDescription className="mt-1 text-sm text-muted-foreground">{s.lead}</DialogDescription>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-4 py-4 sm:px-6">
          {!form && !loadFailed && (
            <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground" role="status">
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              {s.loading}
            </div>
          )}
          {loadFailed && (
            <div className="py-8" role="alert">
              <p className="text-sm">{s.loadError}</p>
              <Button variant="outline" size="lg" className="mt-3" onClick={retry}>
                {s.retry}
              </Button>
            </div>
          )}
          {form && (
            <NicheFields
              s={s}
              form={form}
              patch={patch}
              patchUnpack={patchUnpack}
              identityAvailable={identityAvailable}
              layout="dialog"
            />
          )}
        </div>

        <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-border px-4 py-3 sm:flex-row sm:justify-end sm:px-6">
          <Button variant="ghost" size="lg" className="w-full sm:w-auto" disabled={saving} onClick={() => onOpenChange(false)}>
            {s.cancel}
          </Button>
          <Button
            variant="hero"
            size="lg"
            className="w-full sm:w-auto"
            disabled={!form || saving}
            onClick={() => void submit().then((ok) => ok && onOpenChange(false))}
          >
            {saving ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
            {s.save}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
