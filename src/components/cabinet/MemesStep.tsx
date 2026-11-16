import { useState } from "react";
import { ArrowLeft, Laugh, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { ChoiceChip, Eyebrow } from "./ChoiceChip";
import { MEME_CLIPS, THUMB_GRADIENTS } from "@/lib/cabinet-content";
import { useT } from "@/lib/cabinet-i18n";
import { type Plan } from "@/lib/plan";

/** Охватные ролики во вкладке «Студия»: короткая карточка с переходом в раздел. */
export function MemesCard({ onOpen }: { onOpen: () => void }) {
  const t = useT();
  return (
    <section
      aria-label={t.memes.title}
      className="mb-6 flex max-w-[820px] flex-col gap-3 rounded-lg border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
    >
      <div className="flex min-w-0 items-start gap-3 text-sm">
        <Laugh className="mt-0.5 size-5 shrink-0 text-brand" aria-hidden="true" />
        <div className="min-w-0">
          <div className="text-[15px] font-semibold">{t.memes.title}</div>
        </div>
      </div>
      <Button variant="outline" size="lg" className="w-full shrink-0 sm:w-auto" onClick={onOpen}>
        {t.memes.cardButton}
      </Button>
    </section>
  );
}

export function MemesStep({
  plan,
  nicheLabel,
  onBack,
  embedded = false,
}: {
  plan: Plan;
  nicheLabel: string;
  /** Назад во вкладку «Студия». */
  onBack?: (() => void) | undefined;
  /** Вкладка «Охватные ролики»: без кнопки «назад» и без повторного заголовка. */
  embedded?: boolean;
}) {
  const t = useT();
  const demo = plan !== "active";
  const [shot, setShot] = useState(0);
  const [line, setLine] = useState(0);
  const [own, setOwn] = useState("");
  const [clips, setClips] = useState<string[]>(["door", "sigh"]);
  const total = demo ? 1 : clips.length;

  function toggleClip(id: string) {
    setClips((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  return (
    <>
      {!embedded && onBack && (
        <Button variant="ghost" size="sm" className="-ml-3 mb-3" onClick={onBack}>
          <ArrowLeft aria-hidden="true" /> {t.memes.back}
        </Button>
      )}
      {!embedded && (
        <>
          <Eyebrow>{t.memes.eyebrow}</Eyebrow>
          <h1 className="mt-2 text-[32px] leading-tight">{t.memes.title}</h1>
        </>
      )}

      <h2 className={cn(embedded ? "mt-1" : "mt-9", "text-[17px]")}>{t.memes.shotTitle}</h2>
      <div className="mt-3 grid max-w-[640px] grid-cols-3 gap-2.5 sm:grid-cols-6">
        {THUMB_GRADIENTS.concat(THUMB_GRADIENTS[0] ?? "").map((bg, i) => (
          <button
            key={i}
            type="button"
            aria-pressed={shot === i}
            onClick={() => setShot(i)}
            className={cn(
              "relative aspect-[9/16] cursor-pointer overflow-hidden rounded-md border-2 transition-colors",
              shot === i ? "border-peach" : "border-transparent hover:border-input",
            )}
            style={{ background: bg }}
          >
            <span className="absolute bottom-1 left-1 rounded-sm bg-ink/80 px-1 text-[10px] text-ink-foreground">
              {t.memes.shot(i + 1)}
            </span>
          </button>
        ))}
      </div>

      <h2 className="mt-9 text-[17px]">{t.memes.lineTitle}</h2>
      <div className="mt-3 flex max-w-[760px] flex-col gap-2">
        {t.memes.lines.map((text, i) => (
          <ChoiceChip
            key={text}
            active={line === i && !own}
            onClick={() => {
              setLine(i);
              setOwn("");
            }}
            className="min-h-[52px] py-3"
          >
            {text}
          </ChoiceChip>
        ))}
        <Input
          value={own}
          onChange={(e) => setOwn(e.target.value)}
          placeholder={t.memes.ownLine}
          className="mt-1 h-12 max-w-[760px]"
        />
      </div>

      <h2 className="mt-9 text-[17px]">{t.memes.clipTitle}</h2>
      <div className="mt-3 grid max-w-[820px] gap-2.5 sm:grid-cols-3">
        {MEME_CLIPS.map((clip, i) => {
          const on = clips.includes(clip.id);
          return (
            <button
              key={clip.id}
              type="button"
              aria-pressed={on}
              onClick={() => toggleClip(clip.id)}
              className={cn(
                "flex cursor-pointer items-center gap-3 rounded-lg border-2 p-3 text-left transition-colors",
                on ? "border-peach bg-accent" : "border-border bg-card hover:border-input",
              )}
            >
              <span
                className="h-14 w-10 shrink-0 rounded-sm"
                style={{ background: THUMB_GRADIENTS[i % THUMB_GRADIENTS.length] }}
              />
              <span className="min-w-0">
                <span className="block font-semibold">
                  {t.memes.clips[clip.id]?.title ?? clip.title}
                </span>
                <span className="block text-[13px] text-muted-foreground">
                  {t.memes.clips[clip.id]?.mood ?? clip.mood}
                </span>
              </span>
            </button>
          );
        })}
        <button
          type="button"
          className="flex min-h-[86px] cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-input p-3 text-sm text-muted-foreground transition-colors hover:border-peach hover:text-foreground"
        >
          <Upload className="size-5" aria-hidden="true" />
          {t.memes.uploadOwn}
        </button>
      </div>

      {/* TODO: кнопка пока не вызывает API. Сборка охватных роликов пойдёт
          через reach_templates + воркер (миграция 0016), без разбора исходника каждый раз. */}
      <div className="mt-8 flex flex-wrap items-center gap-3">
        <Button variant="hero" size="xl" disabled={total === 0}>
          {t.memes.build(total)}
        </Button>
        {demo && <span className="text-sm text-muted-foreground">{t.memes.demoNote}</span>}
      </div>
    </>
  );
}
