import { useState } from "react";
import { CheckCircle2, SlidersHorizontal } from "lucide-react";
import { Button, cabinetCtaLgClass } from "@/components/ui/button";
import { DirectionDialog } from "./DirectionDialog";
import type { Brief } from "@/lib/cabinet-content";
import { nicheDisplayLabel } from "@/lib/niche-label";
import { useT } from "@/lib/cabinet-i18n";

type NicheProps = {
  brief: Brief;
  onChange: (patch: Partial<Brief>) => void;
};

const card = "rounded-lg border border-border bg-card p-4 sm:p-5";

/**
 * Направление: коротко - текущее направление и продукт, по кнопке - то же окно
 * «Направление» (DirectionDialog), что и в «Цеху»: одни поля и одно сохранение везде.
 */
export function NicheCard({ brief, onChange, hideTitle }: NicheProps & { onSave?: () => void; hideTitle?: boolean }) {
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const t = useT();
  const label = nicheDisplayLabel(t, brief.niche, brief.nicheSubtype);

  return (
    <section aria-label={t.niche.aria} className="mb-6 max-w-[720px]" data-testid="profile-niche-card">
      {!hideTitle && <h3 className="text-[17px] font-semibold">{t.niche.title}</h3>}
      <div className={hideTitle ? card : `mt-3 ${card}`}>
        <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 text-sm">
            <div className="break-words text-[15px] font-semibold">{label ?? t.niche.none}</div>
            {brief.product.trim() ? (
              <div className="mt-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {t.niche.product}
                </div>
                <div className="mt-0.5 break-words text-muted-foreground">{brief.product.trim()}</div>
              </div>
            ) : null}
            {saved && (
              <div role="status" className="mt-2 text-brand">
                <CheckCircle2 className="mr-1 inline size-4 align-[-3px]" aria-hidden="true" />
                {t.niche.saved}
              </div>
            )}
          </div>
          <Button
            variant="outline"
            size="lg"
            className={`shrink-0 sm:w-auto ${cabinetCtaLgClass}`}
            onClick={() => {
              setSaved(false);
              setOpen(true);
            }}
          >
            <SlidersHorizontal aria-hidden="true" />
            {t.niche.reconfigure}
          </Button>
        </div>
      </div>
      <DirectionDialog
        open={open}
        onOpenChange={setOpen}
        onSaved={(c) => {
          onChange({
            niche: c.niche,
            nicheSubtype: c.nicheSubtype,
            product: c.product,
            audience: c.audience,
            about: c.about,
            site: c.site,
            tone: c.tone,
            notes: c.notes,
          });
          setSaved(true);
        }}
      />
    </section>
  );
}
