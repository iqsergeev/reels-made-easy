import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ChoiceChip, Lead } from "./ChoiceChip";
import { NICHES, type Brief } from "@/lib/cabinet-content";
import { AccountSettings } from "./AccountSettings";

export function CabinetSettings({
  brief,
  onChange,
  onSave,
  passwordReset = false,
}: {
  brief: Brief;
  onChange: (patch: Partial<Brief>) => void;
  onSave: () => void;
  passwordReset?: boolean;
}) {
  return (
    <>
      <h1 className="text-[32px] leading-tight">Настройки</h1>
      <Lead>Заполняется один раз. Дальше всё подбирается под эти ответы само.</Lead>

      <h2 className="mt-7 text-[17px]">Ниша</h2>
      <div className="mt-3 grid max-w-[720px] gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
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

      <div className="mt-6 grid max-w-[720px] gap-4 sm:grid-cols-2">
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

      <Button variant="hero" size="xl" className="mt-7" onClick={onSave}>
        Сохранить
      </Button>

      <AccountSettings passwordReset={passwordReset} />
    </>
  );
}
