import { useState } from "react";
import { Check, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  checkOverlayReadability,
  fitReadableOverlayText,
  OVERLAY_SAFE_ZONE,
  renderStyleForLength,
  overlaySourceText,
  type OverlaySourceState,
} from "@/lib/overlay-source-copy";
import type { HookMode } from "@/lib/podlozhka-project";
import { PodlozhkaPreview } from "./PodlozhkaPreview";

const field =
  "w-full min-w-0 rounded-xl border border-border bg-muted px-3 py-2 text-xs leading-relaxed text-foreground placeholder:text-muted-foreground focus:border-foreground focus:outline-none disabled:opacity-60";
const ghost =
  "inline-flex h-8 cursor-pointer items-center gap-1 rounded-full border border-border bg-[var(--pill)] px-3 text-xs font-medium text-foreground hover:border-foreground/40 disabled:opacity-50";

export function OverlaySourceCard({
  lang,
  mode,
  state,
  busy,
  failed,
  locked,
  canAct,
  canBuild,
  saving,
  videoUrl,
  posterUrl,
  onChange,
  onRewrite,
  onBuild,
  onSave,
}: {
  lang: string;
  mode: HookMode;
  state: OverlaySourceState | null;
  busy: boolean;
  failed: string;
  locked: boolean;
  canAct: boolean;
  canBuild: boolean;
  saving: boolean;
  videoUrl: string | null;
  posterUrl?: string | null | undefined;
  onChange: (patch: Partial<OverlaySourceState>) => void;
  onRewrite: () => void;
  onBuild: () => void;
  onSave: () => void;
}) {
  const en = lang === "en";
  const T = (ru: string, e: string) => (en ? e : ru);
  const [zones, setZones] = useState(false);
  const length = state?.length ?? (mode === "scenario" ? "long" : "short");
  const text = state ? overlaySourceText(state) : "";
  const extra = length === "short" ? (state?.extra ?? "") : "";
  const read = checkOverlayReadability(extra ? `${text} ${extra}` : text, state?.duration, length);
  const off = locked || busy || !state;
  const ready = canAct && !off && Boolean(text.trim());

  return (
    <div className="min-w-0 space-y-3 rounded-2xl border border-border bg-card p-3.5" data-testid="oki-source-card" data-mode={mode}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-foreground">
            {mode === "scenario" ? T("Сценарный комплект прямо в чате", "Scenario set right in the chat") : T("Простой ролик прямо в чате", "Simple reel right in the chat")}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground" data-testid="oki-source-scene">
            {busy
              ? T("Смотрю кадр и пишу текст под него...", "Looking at the frame and writing text for it...")
              : state?.scene
                ? T("В кадре: ", "In frame: ") + state.scene
                : T("Текст подобран под этот исходник", "Text written for this source")}
          </p>
        </div>
        <button type="button" disabled={locked || busy} onClick={onRewrite} data-testid="oki-source-rewrite" className={ghost}>
          <RefreshCw className={cn("size-3", busy && "animate-spin")} aria-hidden="true" />
          {T("Другие варианты", "Other options")}
        </button>
      </div>

      {failed && !busy && (
        <p role="alert" className="text-xs text-foreground" data-testid="oki-source-failed">
          {failed}
        </p>
      )}

      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={T("Длина текста", "Text length")}>
        {(["short", "long"] as const).map((l) => (
          <button
            key={l}
            type="button"
            role="radio"
            aria-checked={length === l}
            disabled={off}
            onClick={() => onChange({ length: l })}
            data-testid={`oki-source-length-${l}`}
            className={cn(
              "min-h-8 cursor-pointer rounded-full border px-3 text-xs font-medium transition-colors disabled:opacity-50",
              length === l ? "border-foreground bg-foreground text-background" : "border-border bg-card text-muted-foreground hover:text-foreground",
            )}
          >
            {l === "short" ? T("Короткий заголовок", "Short headline") : T("Длинный текст", "Long text")}
          </button>
        ))}
      </div>

      <div className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_196px] sm:items-start">
        <div className="min-w-0 space-y-3">
          {length === "short" && state && state.hooks.length > 0 && (
            <div className="flex flex-col gap-1.5" role="radiogroup" aria-label={T("Варианты хуков", "Hook options")}>
              <span className="text-[11px] text-muted-foreground">{T("Варианты хука", "Hook options")}</span>
              {state.hooks.map((h, i) => (
                <button
                  key={`${i}-${h}`}
                  type="button"
                  role="radio"
                  aria-checked={state.short === h}
                  disabled={off}
                  onClick={() => onChange({ short: h })}
                  data-testid={`oki-source-hook-${i}`}
                  className={cn(
                    "w-full cursor-pointer rounded-xl border px-3 py-2 text-left text-xs leading-snug transition-colors disabled:opacity-50",
                    state.short === h ? "border-foreground bg-foreground font-medium text-background" : "border-border bg-muted text-foreground hover:border-foreground/40",
                  )}
                >
                  {h}
                </button>
              ))}
            </div>
          )}

          <label className="block space-y-1">
            <span className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
              <span>{T("Текст на видео", "On-screen text")}</span>
              {state && (
                <span data-testid="oki-source-count">
                  {read.chars}/{read.limit} {T("зн.", "ch.")}
                </span>
              )}
            </span>
            <textarea
              value={text}
              disabled={off}
              rows={length === "long" ? 5 : 3}
              maxLength={length === "long" ? 420 : 140}
              placeholder={busy ? T("Пишу текст...", "Writing the text...") : undefined}
              onChange={(e) => onChange(length === "long" ? { long: e.target.value } : { short: e.target.value })}
              data-testid="oki-source-text"
              className={field}
            />
          </label>

          {state && !read.ok && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-muted px-3 py-2 text-[11px] text-foreground" data-testid="oki-source-readability">
              <span className="min-w-0 flex-1">
                {read.tooLong
                  ? T(
                      `За ${Math.round(state.duration ?? 7)} с зритель успеет прочитать около ${read.limit} знаков.`,
                      `In ${Math.round(state.duration ?? 7)} s a viewer reads about ${read.limit} characters.`,
                    )
                  : T("Текст выходит за безопасную зону кадра.", "The text goes outside the safe zone.")}
              </span>
              <button
                type="button"
                disabled={off}
                onClick={() => {
                  const fitted = fitReadableOverlayText(text, state.duration, length);
                  onChange(length === "long" ? { long: fitted } : { short: fitted, extra: "" });
                }}
                data-testid="oki-source-fit"
                className={ghost}
              >
                {T("Сократить", "Shorten")}
              </button>
            </div>
          )}

          {length === "short" && (
            <label className="block space-y-1">
              <span className="block text-[11px] text-muted-foreground">{T("Подзаголовок (необязательно)", "Subtitle (optional)")}</span>
              <input
                type="text"
                value={extra}
                disabled={off}
                maxLength={50}
                placeholder={T("Короткое пояснение под хуком", "A short note under the hook")}
                onChange={(e) => onChange({ extra: e.target.value })}
                data-testid="oki-source-extra"
                className={field}
              />
            </label>
          )}

          <label className="block space-y-1">
            <span className="block text-[11px] text-muted-foreground">{T("Описание", "Caption")}</span>
            <textarea
              value={state?.caption ?? ""}
              disabled={off}
              rows={mode === "scenario" ? 6 : 4}
              maxLength={2200}
              onChange={(e) => onChange({ caption: e.target.value })}
              data-testid="oki-source-caption"
              className={field}
            />
          </label>
        </div>

        <div className="order-first mx-auto w-full max-w-[200px] min-w-0 space-y-1.5 sm:order-last sm:mx-0 sm:max-w-[196px]" data-testid="oki-podlozhka-preview-wrap">
          <div className="relative">
            <PodlozhkaPreview
              videoUrl={videoUrl}
              posterUrl={posterUrl}
              text={text}
              extraText={extra || null}
              mode={renderStyleForLength(length)}
              emptyLabel={T("Превью кадра 9:16", "9:16 frame preview")}
              testId="oki-podlozhka-preview"
            />
            {zones && (
              <div
                aria-hidden="true"
                data-testid="oki-source-safe-zone"
                className="pointer-events-none absolute rounded-md border border-dashed border-white/80"
                style={{
                  top: `${OVERLAY_SAFE_ZONE.top * 100}%`,
                  bottom: `${(1 - OVERLAY_SAFE_ZONE.bottom) * 100}%`,
                  left: `${OVERLAY_SAFE_ZONE.side * 100}%`,
                  right: `${OVERLAY_SAFE_ZONE.side * 100}%`,
                }}
              />
            )}
          </div>
          <p className="text-center text-[11px] leading-snug text-muted-foreground">{T("Предпросмотр 9:16 - так текст ляжет на кадр", "9:16 preview - this is how the text sits on the frame")}</p>
          <button
            type="button"
            onClick={() => setZones((v) => !v)}
            aria-pressed={zones}
            data-testid="oki-source-zones"
            className="block w-full cursor-pointer text-center text-[11px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            {zones ? T("Скрыть безопасную зону", "Hide safe zone") : T("Показать безопасную зону", "Show safe zone")}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {canBuild && (
          <button
            type="button"
            disabled={!ready}
            onClick={onBuild}
            data-testid="oki-source-create-video"
            className="min-h-10 cursor-pointer rounded-full bg-foreground px-4 text-xs font-semibold text-background disabled:opacity-50"
          >
            {!canAct && !busy && Boolean(text.trim())
              ? T("Готовлю подложку...", "Preparing backing...")
              : T("Создать видео", "Create video")}
          </button>
        )}
        <button
          type="button"
          disabled={!ready || saving}
          onClick={onSave}
          data-testid="oki-source-save-draft"
          className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-4 text-xs font-semibold text-foreground hover:border-foreground/40 disabled:opacity-50"
        >
          {state?.saved && <Check className="size-3.5" aria-hidden="true" />}
          {saving ? T("Сохраняю...", "Saving...") : state?.saved ? T("Сохранено в черновиках", "Saved to drafts") : T("Сохранить в черновики", "Save to drafts")}
        </button>
      </div>
      {state?.saved && (
        <p className="text-[11px] text-muted-foreground" data-testid="oki-source-saved-note">
          {T("Черновик сохранён. Собрать его можно здесь или позже в «Мой контент» на вкладке «Подложки».", "Draft saved. Build it here or later in My content on the Backings tab.")}
        </p>
      )}
    </div>
  );
}
