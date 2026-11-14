import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ChoiceChip, Eyebrow, Lead } from "./ChoiceChip";
import { DEFAULT_PLACEHOLDERS, NICHES, type Brief } from "@/lib/cabinet-content";
import { ProfileScanCard } from "./ProfileScanCard";

const TONES: { id: Brief["tone"]; label: string }[] = [
  { id: "ty", label: "На «ты»" },
  { id: "vy", label: "На «вы»" },
];

/** Нишу спрашиваем один раз: без неё хуки выходят общими. */
export function OnboardStep({
  brief,
  onChange,
  onFinish,
  onScanNotes,
}: {
  brief: Brief;
  onChange: (patch: Partial<Brief>) => void;
  onFinish: () => void;
  onScanNotes?: (notes: string[]) => void;
}) {
  const niche = NICHES.find((n) => n.id === brief.niche);
  const [phProduct, phAudience] = niche?.placeholders ?? DEFAULT_PLACEHOLDERS;

  return (
    <>
      <Eyebrow>Спросим один раз</Eyebrow>
      <h1 className="mt-2 text-[32px] leading-tight">Про что твой блог?</h1>
      <Lead>
        Без этого хуки получатся общими. С этим — про твоё дело и твоих клиентов. Дальше всё будет
        собираться само.
      </Lead>

      <ProfileScanCard onFilled={onChange} onNotes={onScanNotes} />

      <h2 className="mt-7 text-[17px]">Или выбери нишу</h2>
      <div className="mt-3 grid max-w-[760px] gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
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

      <div className="mt-4 max-w-[760px] rounded-lg border border-peach/60 bg-accent p-5">
        <div className="text-xs font-extrabold uppercase tracking-wide text-brand">
          Так будет звучать хук
        </div>
        <p className="mt-2 font-display text-[19px] leading-snug">
          {niche ? niche.sampleHook : "Выбери нишу — покажем пример"}
        </p>
      </div>

      <div className="mt-6 grid max-w-[760px] gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-sm text-muted-foreground">
          Что продаёшь
          <Input
            value={brief.product}
            placeholder={phProduct}
            onChange={(e) => onChange({ product: e.target.value })}
            className="h-12"
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm text-muted-foreground">
          Кому это нужно
          <Input
            value={brief.audience}
            placeholder={phAudience}
            onChange={(e) => onChange({ audience: e.target.value })}
            className="h-12"
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm text-muted-foreground">
          Кодовое слово в комментариях — будет в каждом хуке
          <Input
            value={brief.codeWord}
            placeholder="ГАЙД"
            onChange={(e) => onChange({ codeWord: e.target.value })}
            className="h-12"
          />
        </label>
        <div className="flex flex-col gap-1.5 text-sm text-muted-foreground">
          Обращение к зрителю
          <div className="flex gap-2">
            {TONES.map((t) => (
              <ChoiceChip
                key={t.id}
                active={brief.tone === t.id}
                onClick={() => onChange({ tone: t.id })}
                className="h-12 flex-1 text-center"
              >
                {t.label}
              </ChoiceChip>
            ))}
          </div>
        </div>
      </div>

      <Button variant="hero" size="xl" className="mt-7" onClick={onFinish}>
        Готово, поехали
      </Button>
      <div className="mt-2.5 text-[13px] text-muted-foreground">
        Поменять можно в любой момент в настройках
      </div>
    </>
  );
}
