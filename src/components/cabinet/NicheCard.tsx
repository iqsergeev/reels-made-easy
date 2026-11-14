import { useState } from "react";
import { CheckCircle2, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ChoiceChip } from "./ChoiceChip";
import { NICHES, type Brief } from "@/lib/cabinet-content";

type NicheProps = {
  brief: Brief;
  onChange: (patch: Partial<Brief>) => void;
};

/** Выбор ниши, продукта и кодового слова. Раньше жил в «Настройках». */
export function NicheEditor({ brief, onChange }: NicheProps) {
  return (
    <>
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {NICHES.map((n) => (
          <ChoiceChip
            key={n.id}
            active={brief.niche === n.id}
            onClick={() => onChange({ niche: n.id })}
            className="min-h-[60px] py-3"
          >
            {n.label}
          </ChoiceChip>
        ))}
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-sm text-muted-foreground">
          Что продаёшь
          <Input
            value={brief.product}
            placeholder="Например: консультации по питанию"
            onChange={(e) => onChange({ product: e.target.value })}
            className="h-12"
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm text-muted-foreground">
          Кодовое слово в комментариях
          <Input
            value={brief.codeWord}
            placeholder="РИЛС"
            onChange={(e) => onChange({ codeWord: e.target.value })}
            className="h-12"
          />
        </label>
      </div>
    </>
  );
}

/**
 * Ниша во вкладке «Reels»: коротко — текущая ниша и кодовое слово, по кнопке —
 * редактор. «Отмена» возвращает то, что было до открытия.
 */
export function NicheCard({ brief, onChange, onSave }: NicheProps & { onSave: () => void }) {
  const [editing, setEditing] = useState<Brief | null>(null);
  const [saved, setSaved] = useState(false);
  const niche = NICHES.find((n) => n.id === brief.niche);
  const codeWord = brief.codeWord.trim();

  return (
    <section
      aria-label="Ниша"
      className="mb-6 max-w-[820px] rounded-lg border border-border bg-card p-4 sm:p-5"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 text-sm">
          <div className="text-xs font-extrabold uppercase tracking-wide text-muted-foreground">
            Ниша
          </div>
          <div className="mt-1 text-[15px] font-semibold">{niche?.label ?? "Не выбрана"}</div>
          {(codeWord || brief.product.trim()) && (
            <div className="mt-0.5 break-words text-muted-foreground">
              {brief.product.trim()}
              {brief.product.trim() && codeWord && " · "}
              {codeWord && `Кодовое слово: ${codeWord}`}
            </div>
          )}
          {saved && !editing && (
            <div role="status" className="mt-1 text-brand">
              <CheckCircle2 className="mr-1 inline size-4 align-[-3px]" aria-hidden="true" />
              Сохранили. Следующие ролики соберём под эту нишу.
            </div>
          )}
        </div>
        {!editing && (
          <Button
            variant="outline"
            size="lg"
            className="w-full shrink-0 sm:w-auto"
            onClick={() => {
              setSaved(false);
              setEditing(brief);
            }}
          >
            <SlidersHorizontal aria-hidden="true" />
            Перенастроить нишу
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
              className="w-full sm:w-auto"
              onClick={() => {
                onSave();
                setEditing(null);
                setSaved(true);
              }}
            >
              Сохранить
            </Button>
            <Button
              variant="ghost"
              size="xl"
              className="w-full sm:w-auto"
              onClick={() => {
                onChange(editing);
                setEditing(null);
              }}
            >
              Отмена
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
