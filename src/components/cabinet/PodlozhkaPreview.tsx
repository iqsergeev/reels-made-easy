import { Film } from "lucide-react";
import { cn } from "@/lib/utils";
import { previewParagraphs, type HookMode } from "@/lib/podlozhka-project";
import { ScenarioTextOverlay } from "./ScenarioTextOverlay";

/**
 * «Подложка»: живое превью 9:16 - подложка и текст поверх. Текст живой, до сборки:
 * поменял хук или тип - превью сразу обновилось. Простой - одна белая плашка, сценарный - до 3 абзацев.
 */
export function PodlozhkaPreview({
  videoUrl,
  posterUrl,
  text,
  mode,
  className,
  emptyLabel = "Здесь будет превью",
  testId = "podlozhka-preview",
}: {
  videoUrl?: string | null | undefined;
  posterUrl?: string | null | undefined;
  text: string;
  mode: HookMode;
  className?: string | undefined;
  emptyLabel?: string;
  testId?: string;
}) {
  const paragraphs = previewParagraphs(text, mode);
  return (
    <div
      className={cn(
        "relative aspect-[9/16] w-full overflow-hidden rounded-2xl bg-[#1f1f1f] ring-1 ring-border",
        className,
      )}
      role="img"
      aria-label={paragraphs.length ? `Превью: ${paragraphs.join(" ")}` : emptyLabel}
      style={{ containerType: "inline-size" }}
      data-testid={testId}
      data-mode={mode}
    >
      {videoUrl ? (
        <video
          key={videoUrl}
          src={videoUrl}
          poster={posterUrl ?? undefined}
          className="absolute inset-0 size-full object-cover"
          muted
          loop
          playsInline
          autoPlay
          preload="metadata"
        />
      ) : posterUrl ? (
        <img src={posterUrl} alt="" className="absolute inset-0 size-full object-cover" />
      ) : (
        <span
          className={cn(
            "absolute inset-0 flex flex-col items-center gap-2 px-4 text-center text-sm text-muted-foreground",
            // Когда хук уже есть, подсказку не показываем: остаётся только значок внизу, текст хука ничто не перекрывает.
            paragraphs.length ? "justify-end pb-[18%]" : "justify-center",
          )}
          data-testid={`${testId}-empty`}
        >
          <Film className="size-8" aria-hidden="true" />
          {paragraphs.length ? null : emptyLabel}
        </span>
      )}
      {mode === "scenario" ? (
        <ScenarioTextOverlay paragraphs={paragraphs} />
      ) : paragraphs[0] ? (
        <div className="pointer-events-none absolute inset-x-0 top-[18%] flex justify-center px-[8%]">
          <p
            className="max-w-full rounded-lg bg-white px-3 py-2 text-center text-[clamp(12px,4.2cqw,20px)] font-bold leading-tight text-black [overflow-wrap:anywhere]"
            data-testid={`${testId}-hook`}
          >
            {paragraphs[0]}
          </p>
        </div>
      ) : null}
    </div>
  );
}
