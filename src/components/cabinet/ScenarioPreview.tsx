import { productionTextBriefInput, type ProductionTextNote } from "@/lib/production-text-brief";
import { PlanErrorNote } from "./PlanLimitCard";
import { useCallback, useEffect, useRef, useState } from "react";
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
import type { Brief } from "@/lib/cabinet-content";
import { useLang } from "@/lib/i18n";
import { resolveBrowserStorageUrl } from "@/integrations/supabase/browser-url";
import { useT } from "@/lib/cabinet-i18n";

type Item = { hook: string; caption: string };
const emptyItems = (clips: UploadedClip[]): Item[] => clips.map(() => ({ hook: "", caption: "" }));

/**
 * «Сценарные ролики»: на каждую подложку - придуманная история клиента из ниши.
 * Хук-история на белой плашке (как на видео) и подпись-продолжение, обе можно поправить.
 * Кодового слова нет, «продолжение» не обещаем.
 */
export function ScenarioPreview({
  clips,
  brief,
  accountId,
  note,
  onQueued,
  onBack,
  confirmLabel,
  stickyBarClassName,
}: {
  clips: UploadedClip[];
  brief: Brief;
  accountId?: string | null | undefined;
  note?: ProductionTextNote;
  onQueued: () => void;
  onBack: () => void;
  confirmLabel?: string | undefined;
  stickyBarClassName?: string | undefined;
}) {
  const { lang } = useLang();
  const t = useT();
  const generate = useServerFn(generateScenarioPreview);
  const queueBatch = useServerFn(createReelBatch);
  const [state, setItems] = useState(() => ({ accountId, items: emptyItems(clips) }));
  const items = state.accountId === accountId ? state.items : emptyItems(clips);
  const scope = useRef({ accountId, generation: 0 });
  if (scope.current.accountId !== accountId)
    scope.current = { accountId, generation: scope.current.generation + 1 };
  const [loading, setLoading] = useState<number | "all" | null>(typeof accountId === "string" ? null : "all");
  const [failure, setFailure] = useState({ accountId, error: "" });
  const error = failure.accountId === accountId ? failure.error : "";
  const [submitting, setSubmitting] = useState(false);

  const base = useCallback(
    () => ({
      ...productionTextBriefInput(brief, lang, accountId, note),
      count: clips.length,
    }),
    [brief, lang, clips.length, accountId, note],
  );

  const regenerate = useCallback(
    async (index: number | "all") => {
      const requested = scope.current.generation;
      setLoading(index);
      setFailure({ accountId, error: "" });
      try {
        const res = await generate({
          data:
            index === "all"
              ? base()
              : { ...base(), index, avoid: items.filter((_, i) => i !== index).map((it) => it.hook).filter(Boolean) },
        });
        if (scope.current.generation !== requested) return;
        if (!res.ok) {
          setFailure({ accountId, error: res.error });
          return;
        }
        setItems({ accountId, items: items.map((item, i) => index === "all"
          ? res.items[i] ?? item : i === index ? res.items[0] ?? item : item) });
      } catch {
        if (scope.current.generation === requested) setFailure({ accountId, error: t.hooks.scenarioErr });
      } finally {
        setLoading(null);
      }
    },
    [generate, base, items, t, accountId],
  );

  useEffect(() => {
    if (typeof accountId !== "string") void regenerate("all");
    // Исходный автозапуск старого просмотра сохраняется; выбранный IG требует явного нажатия.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function confirm() {
    setSubmitting(true);
    setFailure({ accountId, error: "" });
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
          niche: base().niche,
          nicheSubtype: base().nicheSubtype,
          lang,
        },
      });
      if (!result.ok) {
        setFailure({ accountId, error: t.serverError(result.error) });
        return;
      }
      onQueued();
    } catch {
      setFailure({ accountId, error: t.hooks.errStart });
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
                  <img src={resolveBrowserStorageUrl(clip.previewUrl)} alt="" className="size-full object-cover" />
                ) : (
                  <video src={resolveBrowserStorageUrl(clip.previewUrl)} poster={clip.posterUrl ? resolveBrowserStorageUrl(clip.posterUrl) : undefined} muted playsInline loop autoPlay preload="metadata" className="size-full object-cover" />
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
                onChange={(e) => setItems({ accountId, items: items.map((it, j) => j === i ? { ...it, hook: e.target.value } : it) })}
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
                  onChange={(e) => setItems({ accountId, items: items.map((it, j) => j === i ? { ...it, caption: e.target.value } : it) })}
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

      <PlanErrorNote error={error} />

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
