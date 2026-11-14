import { Button } from "@/components/ui/button";
import { Lead } from "./ChoiceChip";
import { useT } from "@/lib/cabinet-i18n";

/** Автопубликация — отдельная платная опция поверх монтажа. */
export function AutopostOffer({ onConnect }: { onConnect: () => void }) {
  const t = useT();
  return (
    <>
      <h1 className="text-[32px] leading-tight">{t.autopost.title}</h1>
      <Lead>{t.autopost.lead}</Lead>

      <div className="mt-6 grid max-w-[760px] gap-3 sm:grid-cols-2">
        {t.autopost.features.map((f) => (
          <div key={f.title} className="rounded-lg border border-border bg-card p-5 shadow-card">
            <div className="font-semibold">{f.title}</div>
            <div className="mt-1 text-sm text-muted-foreground">{f.note}</div>
          </div>
        ))}
      </div>

      <div className="mt-6 flex max-w-[760px] flex-wrap items-center justify-between gap-4 rounded-lg border border-peach/60 bg-accent p-6">
        <div>
          <div className="font-display text-[28px] font-bold">
            {t.autopost.price}{" "}
            <span className="font-sans text-[15px] font-medium text-muted-foreground">
              {t.autopost.perMonth}
            </span>
          </div>
          <div className="mt-1 text-[13px] text-muted-foreground">{t.autopost.requirement}</div>
        </div>
        <Button variant="hero" size="xl" onClick={onConnect}>
          {t.autopost.connect}
        </Button>
      </div>
    </>
  );
}
