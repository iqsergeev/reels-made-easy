import { AlignCenter, AlignLeft, AlignRight, ArrowDownToLine, ArrowUpToLine, FoldVertical } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import {
  TEXT_ALIGNS,
  TEXT_BACKGROUNDS,
  TEXT_POSITIONS,
  DEFAULT_TEXT_POSITION,
  TEXT_STYLE_IN_FINAL_VIDEO,
  isDefaultTextStyle,
  resolveTextStyle,
  type TextAlign,
  type TextBackground,
  type TextPosition,
  type TextStyle,
  type TextStyleMode,
} from "@/lib/text-style";

export type TextStyleLabels = {
  title: string;
  backgroundAria: string;
  alignAria: string;
  background: Record<Exclude<TextBackground, "dark">, string> & { dark?: string };
  align: Record<TextAlign, string>;
  /** «Сверху / По центру / Снизу» - только у простого хука; нет - переключателя нет. */
  positionAria?: string;
  position?: Record<TextPosition, string>;
  /** Показывается, пока воркер сборки не учитывает выбор. */
  pendingNote: string;
};

const POSITION_ICONS: Record<TextPosition, ReactNode> = {
  top: <ArrowUpToLine className="size-4 shrink-0" aria-hidden="true" />,
  center: <FoldVertical className="size-4 shrink-0" aria-hidden="true" />,
  bottom: <ArrowDownToLine className="size-4 shrink-0" aria-hidden="true" />,
};

const ALIGN_ICONS: Record<TextAlign, ReactNode> = {
  left: <AlignLeft className="size-4 shrink-0" aria-hidden="true" />,
  center: <AlignCenter className="size-4 shrink-0" aria-hidden="true" />,
  right: <AlignRight className="size-4 shrink-0" aria-hidden="true" />,
};

function Segmented<T extends string>({
  value,
  options,
  ariaLabel,
  onChange,
  disabled,
  testId,
}: {
  value: T;
  options: { id: T; label: string; content: ReactNode }[];
  ariaLabel: string;
  onChange: (next: T) => void;
  disabled: boolean;
  testId: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className="grid w-full min-w-0 grid-cols-3 gap-1 rounded-xl bg-muted p-1"
      data-testid={testId}
      data-value={value}
    >
      {options.map((o) => {
        const on = value === o.id;
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={o.label}
            disabled={disabled}
            onClick={() => !on && onChange(o.id)}
            className={cn(
              "flex min-h-10 min-w-0 items-center justify-center gap-1 rounded-lg px-1 py-1 text-center text-[11px] font-semibold leading-tight transition-colors disabled:opacity-50",
              on
                ? "bg-foreground text-background shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
            data-testid={`${testId}-${o.id}`}
          >
            {o.content}
          </button>
        );
      })}
    </div>
  );
}

/**
 * «Текст на видео»: фон под текстом (без фона / полупрозрачная / плотная плашка) и выравнивание.
 * Цвет и обводку не даём. Выбор сразу уходит в превью, а при сборке сохраняется вместе с роликом.
 */
export function TextStyleControls({
  value,
  mode,
  onChange,
  labels,
  disabled = false,
  testId = "workshop-text-style",
}: {
  value: Partial<TextStyle> | null | undefined;
  mode: TextStyleMode;
  onChange: (next: TextStyle) => void;
  labels: TextStyleLabels;
  disabled?: boolean;
  testId?: string;
}) {
  const style = resolveTextStyle(value, mode);
  return (
    <fieldset className="min-w-0 space-y-2" data-testid={testId} data-mode={mode}>
      <legend className="mb-1 text-xs font-semibold text-foreground">{labels.title}</legend>
      {mode === "simple" && labels.position ? (
        <Segmented
          value={style.position ?? DEFAULT_TEXT_POSITION}
          ariaLabel={labels.positionAria ?? ""}
          disabled={disabled}
          testId={`${testId}-position`}
          onChange={(position) => onChange({ ...style, position })}
          options={TEXT_POSITIONS.map((id) => ({
            id,
            label: labels.position![id],
            content: (
              <>
                {POSITION_ICONS[id]}
                <span className="min-w-0 [overflow-wrap:break-word]">{labels.position![id]}</span>
              </>
            ),
          }))}
        />
      ) : null}
      <Segmented
        value={style.background}
        ariaLabel={labels.backgroundAria}
        disabled={disabled}
        testId={`${testId}-bg`}
        onChange={(background) => onChange({ ...style, background })}
        options={TEXT_BACKGROUNDS.map((id) => ({
          id,
          label: labels.background[id] ?? (id === "dark" ? "Тёмная" : id),
          content: (
            <span className="min-w-0 [overflow-wrap:break-word]">{labels.background[id] ?? (id === "dark" ? "Тёмная" : id)}</span>
          ),
        }))}
      />
      <Segmented
        value={style.align}
        ariaLabel={labels.alignAria}
        disabled={disabled}
        testId={`${testId}-align`}
        onChange={(align) => onChange({ ...style, align })}
        options={TEXT_ALIGNS.map((id) => ({
          id,
          label: labels.align[id],
          content: (
            <>
              {ALIGN_ICONS[id]}
              <span className="min-w-0 [overflow-wrap:break-word]">{labels.align[id]}</span>
            </>
          ),
        }))}
      />
      {!TEXT_STYLE_IN_FINAL_VIDEO && !isDefaultTextStyle(value, mode) ? (
        <p className="min-w-0 text-xs text-muted-foreground" data-testid={`${testId}-pending`}>
          {labels.pendingNote}
        </p>
      ) : null}
    </fieldset>
  );
}
