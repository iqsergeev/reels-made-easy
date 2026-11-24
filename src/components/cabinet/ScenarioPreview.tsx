import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { LoaderCircle, RefreshCw, Sparkles } from "lucide-react";
import { Button, cabinetCtaClass, cabinetCtaLgClass, cabinetStickyBarClass } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { isImageType } from "@/lib/upload-queue";
import type { UploadedClip } from "./StartStep";
import { createReelBatch } from "@/lib/reel-batches.functions";
import { generateScenarioPreview } from "@/lib/scenario-reels.functions";
import { SCENARIO_CAPTION_MAX, SCENARIO_HOOK_MAX, finalizeScenarioHook } from "@/lib/scenario-reels";
import { sanitizeDashes } from "@/lib/hook-text";
import { cleanSubtype, type Brief } from "@/lib/cabinet-content";
import { useLang } from "@/lib/i18n";
import { useT } from "@/lib/cabinet-i18n";

type Item = { hook: string; caption: string };

/**
 * «Сценарные ролики»: на каждую подложку - придуманная история клиента из ниши.
 * Хук-история на белой плашке (как на видео) и подпись-продолжение, обе можно поправить.
 * Кодового слова нет, «продолжение» не обещаем.
 */
export function ScenarioPreview({
  clips,
  brief,
  onQueued,
  onBack,
  confirmLabel,
  stickyBarClassName,
}: {
  clips: UploadedClip[];
  brief: Brief;
  onQueued: () => void;
  onBack: () => void;
  confirmLabel?: string | undefined;
  stickyBarClassName?: string | undefined;
}) {
  const { lang } = useLang();
  const t = useT();
  const generate = useServerFn(generateScenarioPreview);
  const queueBatch = useServerFn(createReelBatch);
  const [items, setItems] = useState<Item[]>(() => clips.map(() => ({ hook: "", caption: "" })));
  const [loading, setLoading] = useState<number | "all" | null>("all");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const base = useCallback(
    () => ({
      niche: brief.niche || null,
      nicheSubtype: cleanSubtype(brief.niche, brief.nicheSubtype),
      product: brief.product.slice(0, 200),
      audience: brief.audience.slice(0, 200),
      tone: brief.tone,
      notes: brief.notes.slice(0, 5).map((n) => n.slice(0, 300)),
      about: brief.about.slice(0, 600),
      lang,
      count: clips.length,
    }),
    [brief, lang, clips.length],
  );

  const regenerate = useCallback(
    async (index: number | "all") => {
      setLoading(index);
      setError("");
      try {
        const res = await generate({
          data:
            index === "all"
              ? base()
              : { ...base(), index, avoid: items.filter((_, i) => i !== index).map((it) => it.hook).filter(Boolean) },
        });
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setItems((cur) =>
          index === "all"
            ? clips.map((_, i) => res.items[i] ?? cur[i] ?? { hook: "", caption: "" })
            : cur.map((it, i) => (i === index ? res.items[0] ?? it : it)),
        );
      } catch {
        setError(t.hooks.scenarioErr);
      } finally {
        setLoading(null);
      }
    },
    [generate, base, items, clips, t],
  );

  useEffect(() => {
    void regenerate("all");
    // Истории пишем один раз при открытии вида.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function confirm() {
    setSubmitting(true);
    setError("");
    try {
      const result = await queueBatch({
        data: {
          style: "scenario",
          assets: clips.map((c, i) => ({
            path: c.path,
            name: c.name,
            size: c.size,
            contentType: c.contentType,
            hookText: finalizeScenarioHook(items[i]!.hook),
            scenarioCaption: sanitizeDashes(items[i]!.caption).trim(),
          })),
          niche: brief.niche || null,
          nicheSubtype: cleanSubtype(brief.niche, brief.nicheSubtype),
          lang,
        },
      });
      if (!result.ok) {
        setError(t.serverError(result.error));
        return;
      }
      onQueued();
    } catch {
      setError(t.hooks.errStart);
    } finally {
      setSubmitting(false);
    }
  }

  const busy = loading !== null || submitting;
  const incomplete = items.some((it) => !it.hook.trim() || !it.caption.trim());

  return (
    <>
      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-end">
        <Button
          variant="outline"
          size="lg"
          className={`h-12 sm:w-auto ${cabinetCtaLgClass}`}
          disabled={busy}
          onClick={() => void regenerate("all")}
        >
          {loading === "all" ? <LoaderCircle className="animate-spin" /> : <RefreshCw />} {t.hooks.scenarioRegenerateAll}
        </Button>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{t.hooks.scenarioNote}</p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {clips.map((clip, i) => {
          const writing = loading === "all" || loading === i;
          const item = items[i] ?? { hook: "", caption: "" };
          return (
            <div key={clip.path} className="flex flex-col gap-2 rounded-lg border border-border bg-card p-2" data-testid="scenario-card">
              <div className="relative aspect-[9/16] overflow-hidden rounded-md bg-muted">
                {isImageType(clip.contentType) ? (
                  <img src={clip.previewUrl} alt="" className="size-full object-cover" />
                ) : (
                  <video src={clip.previewUrl} poster={clip.posterUrl} muted playsInline loop autoPlay preload="metadata" className="size-full object-cover" />
                )}
                {/* Как на видео: белая плашка, чёрный жирный текст по центру. */}
                <div className="absolute inset-x-2 top-1/2 -translate-y-1/2 rounded-md bg-white px-2 py-1.5 text-center text-[11px] font-bold leading-snug text-[#111]">
                  {writing ? t.hooks.scenarioWriting : item.hook}
                </div>
              </div>
              <label className="px-1 text-xs text-muted-foreground" htmlFor={`scenario-hook-${i}`}>
                {t.hooks.clipLabel(i + 1, clip.name)}
              </label>
              <Textarea
                id={`scenario-hook-${i}`}
                value={item.hook}
                maxLength={SCENARIO_HOOK_MAX}
                rows={5}
                disabled={writing}
                onChange={(e) => setItems((cur) => cur.map((it, j) => (j === i ? { ...it, hook: e.target.value } : it)))}
                className="text-sm"
              />
              <details className="rounded-md border border-border px-2 py-1.5">
                <summary className="cursor-pointer text-xs font-semibold">{t.hooks.scenarioCaption(item.caption.length)}</summary>
                <Textarea
                  aria-label={t.hooks.scenarioCaptionAria(i + 1)}
                  value={item.caption}
                  maxLength={SCENARIO_CAPTION_MAX}
                  rows={12}
                  disabled={writing}
                  onChange={(e) => setItems((cur) => cur.map((it, j) => (j === i ? { ...it, caption: e.target.value } : it)))}
                  className="mt-2 text-[13px]"
                />
              </details>
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => void regenerate(i)}>
                {loading === i ? <LoaderCircle className="animate-spin" /> : <RefreshCw />} {t.hooks.scenarioAnother}
              </Button>
            </div>
          );
        })}
      </div>

      {error && (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {error}
        </p>
      )}

      <div className={stickyBarClassName ?? cabinetStickyBarClass} data-sticky-cta="">
        <Button
          variant="hero"
          size="xl"
          className={`sm:w-auto ${cabinetCtaClass}`}
          disabled={busy || incomplete}
          onClick={() => void confirm()}
        >
          {submitting ? <LoaderCircle className="animate-spin" /> : <Sparkles />} {confirmLabel ?? t.hooks.confirm(clips.length)}
        </Button>
      </div>
      <Button variant="outline" size="xl" className={`mt-3 sm:w-auto ${cabinetCtaClass}`} disabled={submitting} onClick={onBack}>
        {t.hooks.replace}
      </Button>
    </>
  );
}
