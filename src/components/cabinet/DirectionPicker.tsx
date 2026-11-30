import { useState } from "react";
import { Input } from "@/components/ui/input";
import { ChoiceChip } from "./ChoiceChip";
import {
  NICHES,
  NICHE_SUBTYPE_MAX,
  knownSubtype,
  nicheById,
  type Brief,
} from "@/lib/cabinet-content";
import { useT } from "@/lib/cabinet-i18n";

type Props = {
  brief: Pick<Brief, "niche" | "nicheSubtype">;
  onChange: (patch: Partial<Brief>) => void;
  /** Подпись группы для скринридера. */
  ariaLabel?: string;
};

/**
 * Выбор направления и подтипа (риелтор / брокер, психолог / таролог / «Другое»).
 * Список - NICHES в cabinet-content: новый подтип добавляется одной строкой там.
 */
export function DirectionPicker({ brief, onChange, ariaLabel }: Props) {
  const t = useT();
  const niche = brief.niche ? nicheById(brief.niche) : null;
  const sub = brief.nicheSubtype;
  const isCustom = Boolean(niche && sub && !knownSubtype(niche.id, sub));
  const [otherOpen, setOtherOpen] = useState(isCustom);
  const showOther = Boolean(niche?.allowCustom) && (otherOpen || isCustom);

  return (
    <div>
      <div
        className="grid gap-2.5 sm:grid-cols-3"
        role="group"
        aria-label={ariaLabel ?? t.niche.title}
      >
        {NICHES.map((n) => (
          <ChoiceChip
            key={n.id}
            active={brief.niche === n.id}
            onClick={() => {
              if (brief.niche === n.id) return;
              setOtherOpen(false);
              onChange({ niche: n.id, nicheSubtype: "" });
            }}
            className="min-h-[52px] py-3"
          >
            {t.niches[n.id].label}
          </ChoiceChip>
        ))}
      </div>

      {niche && (niche.subtypes.length > 0 || niche.allowCustom) && (
        <div className="mt-5">
          <div className="text-sm text-muted-foreground">{t.niche.subtypeTitle}</div>
          <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label={t.niche.subtypeTitle}>
            {niche.subtypes.map((s) => (
              <ChoiceChip
                key={s.id}
                active={sub === s.id}
                onClick={() => {
                  setOtherOpen(false);
                  onChange({ nicheSubtype: sub === s.id ? "" : s.id });
                }}
                className="min-h-[44px] rounded-full px-4 py-2 text-[14px]"
              >
                {t.nicheSubtypes[s.id] ?? s.id}
              </ChoiceChip>
            ))}
            {niche.allowCustom && (
              <ChoiceChip
                active={showOther}
                onClick={() => {
                  if (showOther) {
                    setOtherOpen(false);
                    if (isCustom) onChange({ nicheSubtype: "" });
                  } else {
                    setOtherOpen(true);
                    if (knownSubtype(niche.id, sub)) onChange({ nicheSubtype: "" });
                  }
                }}
                className="min-h-[44px] rounded-full px-4 py-2 text-[14px]"
              >
                {t.niche.subtypeOther}
              </ChoiceChip>
            )}
          </div>
          {showOther && (
            <label className="mt-3 flex flex-col gap-1.5 text-sm text-muted-foreground">
              {t.niche.subtypeOtherLabel}
              <Input
                value={isCustom ? sub : ""}
                maxLength={NICHE_SUBTYPE_MAX}
                placeholder={t.niche.subtypeOtherPlaceholder}
                onChange={(e) => onChange({ nicheSubtype: e.target.value })}
                className="h-12"
                // Фокус - только после нажатия «Другое»; уже сохранённый свой вариант не открывает клавиатуру.
                autoFocus={otherOpen && !isCustom}
              />
            </label>
          )}
        </div>
      )}
    </div>
  );
}
