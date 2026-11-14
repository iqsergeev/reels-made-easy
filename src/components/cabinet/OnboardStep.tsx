import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ChoiceChip, Eyebrow, Lead } from "./ChoiceChip";
import { NICHES, type Brief } from "@/lib/cabinet-content";
import { useT } from "@/lib/cabinet-i18n";
import { ProfileScanCard } from "./ProfileScanCard";

const TONES: { id: Brief["tone"]; key: "toneTy" | "toneVy" }[] = [
  { id: "ty", key: "toneTy" },
  { id: "vy", key: "toneVy" },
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
  const t = useT();
  const niche = NICHES.find((n) => n.id === brief.niche);
  const [phProduct, phAudience] = niche ? t.niches[niche.id].placeholders : t.defaultPlaceholders;

  return (
    <>
      <Eyebrow>{t.onboard.eyebrow}</Eyebrow>
      <h1 className="mt-2 text-[32px] leading-tight">{t.onboard.title}</h1>
      <Lead>{t.onboard.lead}</Lead>

      <ProfileScanCard onFilled={onChange} onNotes={onScanNotes} />

      <h2 className="mt-7 text-[17px]">{t.onboard.pickNiche}</h2>
      <div className="mt-3 grid max-w-[760px] gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {NICHES.map((n) => (
          <ChoiceChip
            key={n.id}
            active={brief.niche === n.id}
            onClick={() => onChange({ niche: n.id })}
            className="min-h-[60px] py-3"
          >
            {t.niches[n.id].label}
          </ChoiceChip>
        ))}
      </div>

      <div className="mt-4 max-w-[760px] rounded-lg border border-peach/60 bg-accent p-5">
        <div className="text-xs font-extrabold uppercase tracking-wide text-brand">
          {t.onboard.hookSound}
        </div>
        <p className="mt-2 font-display text-[19px] leading-snug">
          {niche ? t.niches[niche.id].sampleHook : t.onboard.pickForSample}
        </p>
      </div>

      <div className="mt-6 grid max-w-[760px] gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-sm text-muted-foreground">
          {t.onboard.product}
          <Input
            value={brief.product}
            placeholder={phProduct}
            onChange={(e) => onChange({ product: e.target.value })}
            className="h-12"
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm text-muted-foreground">
          {t.onboard.audience}
          <Input
            value={brief.audience}
            placeholder={phAudience}
            onChange={(e) => onChange({ audience: e.target.value })}
            className="h-12"
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm text-muted-foreground">
          {t.onboard.codeWord}
          <Input
            value={brief.codeWord}
            placeholder={t.onboard.codeWordPlaceholder}
            onChange={(e) => onChange({ codeWord: e.target.value })}
            className="h-12"
          />
        </label>
        <div className="flex flex-col gap-1.5 text-sm text-muted-foreground">
          {t.onboard.tone}
          <div className="flex gap-2">
            {TONES.map((tone) => (
              <ChoiceChip
                key={tone.id}
                active={brief.tone === tone.id}
                onClick={() => onChange({ tone: tone.id })}
                className="h-12 flex-1 text-center"
              >
                {t.onboard[tone.key]}
              </ChoiceChip>
            ))}
          </div>
        </div>
      </div>

      <Button variant="hero" size="xl" className="mt-7" onClick={onFinish}>
        {t.onboard.finish}
      </Button>
      <div className="mt-2.5 text-[13px] text-muted-foreground">{t.onboard.changeLater}</div>
    </>
  );
}
