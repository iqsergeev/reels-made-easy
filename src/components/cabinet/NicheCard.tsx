import { useState } from "react";
import { CheckCircle2, SlidersHorizontal } from "lucide-react";
import { Button, cabinetCtaClass, cabinetCtaLgClass } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ChoiceChip } from "./ChoiceChip";
import { NICHES, type Brief } from "@/lib/cabinet-content";
import { useT } from "@/lib/cabinet-i18n";

type NicheProps = {
  brief: Brief;
  onChange: (patch: Partial<Brief>) => void;
};

/** Выбор ниши и продукта. Кодовое слово выбирается при создании партии. */
export function NicheEditor({ brief, onChange }: NicheProps) {
  const t = useT();
  return (
    <>
      <div className="grid gap-2.5 sm:grid-cols-2">
        {NICHES.map((n) => (
          <ChoiceChip
            key={n.id}
            active={brief.niche === n.id}
            onClick={() => onChange({ niche: n.id })}
            className="min-h-[52px] py-3"
          >
            {t.niches[n.id].label}
          </ChoiceChip>
        ))}
      </div>

      <label className="mt-5 flex flex-col gap-1.5 text-sm text-muted-foreground">
        {t.niche.product}
        <Input
          value={brief.product}
          placeholder={t.niche.productPlaceholder}
          onChange={(e) => onChange({ product: e.target.value })}
          className="h-12"
        />
      </label>
    </>
  );
}

const card = "rounded-lg border border-border bg-card p-4 sm:p-5";

/**
 * Ниша во вкладке «Студия»: коротко — текущая ниша и продукт, по кнопке —
 * редактор. «Отмена» возвращает то, что было до открытия.
 */
export function NicheCard({ brief, onChange, onSave }: NicheProps & { onSave: () => void }) {
  const [editing, setEditing] = useState<Brief | null>(null);
  const [saved, setSaved] = useState(false);
  const t = useT();
  const niche = NICHES.find((n) => n.id === brief.niche);

  return (
    <section aria-label={t.niche.aria} className="mb-6 max-w-[720px]">
      <h3 className="text-[17px] font-semibold">{t.niche.title}</h3>
      <div className={`mt-3 ${card}`}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 text-sm">
            <div className="text-[15px] font-semibold">
              {niche ? t.niches[niche.id].label : t.niche.none}
            </div>
            {brief.product.trim() ? (
              <div className="mt-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {t.niche.product}
                </div>
                <div className="mt-0.5 break-words text-muted-foreground">{brief.product.trim()}</div>
              </div>
            ) : null}
            {saved && !editing && (
              <div role="status" className="mt-2 text-brand">
                <CheckCircle2 className="mr-1 inline size-4 align-[-3px]" aria-hidden="true" />
                {t.niche.saved}
              </div>
            )}
          </div>
          {!editing && (
            <Button
              variant="outline"
              size="lg"
              className={`shrink-0 sm:w-auto ${cabinetCtaLgClass}`}
              onClick={() => {
                setSaved(false);
                setEditing(brief);
              }}
            >
              <SlidersHorizontal aria-hidden="true" />
              {t.niche.reconfigure}
            </Button>
          )}
        </div>

        {editing && (
          <div className="mt-5 border-t border-border pt-5">
            <NicheEditor brief={brief} onChange={onChange} />
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <Button
                variant="hero"
                size="xl"
                className={`sm:w-auto ${cabinetCtaClass}`}
                onClick={() => {
                  onSave();
                  setEditing(null);
                  setSaved(true);
                }}
              >
                {t.niche.save}
              </Button>
              <Button
                variant="ghost"
                size="xl"
                className={`sm:w-auto ${cabinetCtaClass}`}
                onClick={() => {
                  onChange(editing);
                  setEditing(null);
                }}
              >
                {t.niche.cancel}
              </Button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
