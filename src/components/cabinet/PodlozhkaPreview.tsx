import { useEffect, useState } from "react";
import { Film } from "lucide-react";
import { resolveBrowserStorageUrl, resolveBrowserVideoUrl } from "@/integrations/supabase/browser-url";
import { cn } from "@/lib/utils";
import { previewParagraphs, type HookMode } from "@/lib/podlozhka-project";
import { plateColor, plateTextColor, resolveTextStyle, textGlow, type TextStyle } from "@/lib/text-style";
import { hookForVideo } from "@/lib/hook-text";
import {
  PLATE_FONT_CQW,
  PLATE_LINE_HEIGHT,
  PLATE_PAD_CQW,
  PLATE_SIDE_PCT,
  platePlacementCss,
  wrapPlateLines,
} from "@/lib/hook-position";
import { ScenarioTextOverlay } from "./ScenarioTextOverlay";

/**
 * «Подложка»: живое превью 9:16 - подложка и текст поверх. Текст живой, до сборки:
 * поменял хук или тип - превью сразу обновилось. Простой - одна белая плашка, сценарный - до 3 абзацев.
 */
export function PodlozhkaPreview({
  videoUrl,
  posterUrl,
  text,
  extraText,
  mode,
  className,
  emptyLabel = "Здесь будет превью",
  testId = "podlozhka-preview",
  textStyle,
}: {
  videoUrl?: string | null | undefined;
  posterUrl?: string | null | undefined;
  text: string;
  extraText?: string | null | undefined;
  mode: HookMode;
  className?: string | undefined;
  emptyLabel?: string;
  testId?: string;
  /** Фон и выравнивание текста («Цех»); нет - прежний вид: плотная белая плашка. */
  textStyle?: Partial<TextStyle> | null | undefined;
}) {
  const style = resolveTextStyle(textStyle, mode);
  const paragraphs = previewParagraphs(text, mode);
  // Простой хук: основной заголовок + опциональный короткий доп. текст отдельными плашками.
  const hookLines = mode === "simple" && paragraphs[0] ? wrapPlateLines(hookForVideo(paragraphs[0])) : [];
  const extraClean = extraText?.trim() ?? "";
  const extraLines = mode === "simple" && extraClean ? wrapPlateLines(hookForVideo(extraClean)) : [];
  const position = style.position ?? "center";
  const resolvedVideoUrl = videoUrl ? resolveBrowserVideoUrl(videoUrl) : null;
  const resolvedPosterUrl = posterUrl ? resolveBrowserStorageUrl(posterUrl) : null;
  const [videoFailed, setVideoFailed] = useState(false);
  const [posterFailed, setPosterFailed] = useState(false);
  useEffect(() => { setVideoFailed(false); }, [resolvedVideoUrl]);
  useEffect(() => { setPosterFailed(false); }, [resolvedPosterUrl]);
  const showVideo = Boolean(resolvedVideoUrl && !videoFailed);
  const showPoster = Boolean(resolvedPosterUrl && !posterFailed);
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
      {showPoster && (
        <img
          src={resolvedPosterUrl!}
          alt=""
          className="absolute inset-0 size-full object-cover"
          onError={() => setPosterFailed(true)}
        />
      )}
      {showVideo ? (
        <video
          key={resolvedVideoUrl!}
          src={resolvedVideoUrl!}
          poster={showPoster ? resolvedPosterUrl! : undefined}
          className="absolute inset-0 size-full object-cover"
          muted
          loop
          playsInline
          autoPlay
          preload="metadata"
          onError={() => setVideoFailed(true)}
          onLoadedMetadata={(e) => {
            if (!showPoster && e.currentTarget.currentTime === 0) {
              try { e.currentTarget.currentTime = 0.001; } catch { /* noop */ }
            }
          }}
        />
      ) : showPoster ? null : (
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
        <ScenarioTextOverlay paragraphs={paragraphs} textStyle={textStyle} />
      ) : hookLines.length ? (
        <div
          className={cn(
            "pointer-events-none absolute inset-x-0 flex flex-col gap-2",
            style.align === "left" && "items-start",
            style.align === "center" && "items-center",
            style.align === "right" && "items-end",
          )}
          style={{ ...platePlacementCss(position), paddingInline: `${PLATE_SIDE_PCT}%` }}
          data-testid={`${testId}-plate`}
          data-position={position}
        >
          <p
            className={cn(
              "max-w-full whitespace-pre font-bold",
              style.align === "left" && "text-left",
              style.align === "center" && "text-center",
              style.align === "right" && "text-right",
            )}
            style={{
              fontSize: `${PLATE_FONT_CQW}cqw`,
              lineHeight: PLATE_LINE_HEIGHT,
              padding: `${PLATE_PAD_CQW}cqw`,
              color: plateTextColor(style.background),
              backgroundColor: plateColor(style.background),
              textShadow: textGlow(style.background, "simple"),
            }}
            data-testid={`${testId}-hook`}
            data-text-bg={style.background}
            data-text-color={plateTextColor(style.background)}
            data-text-align={style.align}
          >
            {hookLines.join("\n")}
          </p>
          {extraLines.length > 0 && (
            <p
              className={cn(
                "max-w-full whitespace-pre font-semibold",
                style.align === "left" && "text-left",
                style.align === "center" && "text-center",
                style.align === "right" && "text-right",
              )}
              style={{
                fontSize: `${PLATE_FONT_CQW * 0.78}cqw`,
                lineHeight: PLATE_LINE_HEIGHT,
                padding: `${PLATE_PAD_CQW * 0.75}cqw`,
                color: plateTextColor(style.background),
                backgroundColor: plateColor(style.background),
                textShadow: textGlow(style.background, "simple"),
              }}
              data-testid={`${testId}-extra`}
            >
              {extraLines.join("\n")}
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}
