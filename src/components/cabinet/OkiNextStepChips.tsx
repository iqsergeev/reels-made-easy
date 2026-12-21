import { ChevronRight } from "lucide-react";
import type { OkiNextChip } from "@/lib/oki-next-steps";

const LETTERS = "ABCDEFGH";

/** Короткие пояснения для неочевидных действий. Простые пункты остаются в одну строку. */
const HINTS: Record<string, string> = {
  "Сделать видео с подложкой": "Прикрепи ролик с телефона - соберу Reels с текстом",
  "Подключить аккаунт": "Instagram, TikTok или Facebook прямо в чате",
  "Экспресс-распаковка": "4 вопроса, чтобы OKI писал твоим голосом",
  "Разобрать аккаунт": "Анализ профиля, слабых мест и точек роста",
  "Сделать карусель": "Слайды с текстом под твою тему",
  "Создать видео нейросетями": "Генерация ролика по описанию",
};

/** Отдельная карточка «Что делаем дальше?» со следующими шагами под последним ответом OKI. */
export function OkiNextStepChips({
  chips,
  disabled,
  label,
  onPick,
  className,
}: {
  chips: OkiNextChip[];
  disabled?: boolean;
  label: string;
  onPick: (chip: OkiNextChip) => void;
  className?: string;
}) {
  if (chips.length < 2) return null;
  return (
    <div
      className={`w-full min-w-0 max-w-[90%] rounded-[20px] border border-border bg-muted/40 p-4 ${className ?? ""}`}
      role="group"
      aria-label={label}
      data-testid="oki-next-steps"
    >
      <p className="mb-3 text-base font-semibold leading-snug text-foreground" aria-hidden="true">
        Что делаем дальше?
      </p>
      <div className="flex flex-col gap-2">
        {chips.map((chip, i) => {
          const hint = HINTS[chip.label];
          const hintId = hint ? "oki-next-hint-" + chip.id : undefined;
          return (
          <button
            key={chip.id}
            type="button"
            data-next={chip.id}
            disabled={disabled}
            onClick={() => onPick(chip)}
            aria-label={chip.label}
            aria-describedby={hintId}
            className="flex w-full min-w-0 cursor-pointer items-center gap-3 rounded-xl border border-border bg-background px-3.5 py-3 text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span
              aria-hidden="true"
              className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-muted text-[13px] font-semibold text-muted-foreground"
            >
              {LETTERS[i] ?? i + 1}
            </span>
            <span className="flex min-w-0 flex-1 flex-col text-left">
              <span className="break-words text-[15px] font-medium leading-snug">{chip.label}</span>
              {hint && (
                <span id={hintId} className="mt-0.5 break-words text-[13px] leading-snug text-muted-foreground">
                  {hint}
                </span>
              )}
            </span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          </button>
          );
        })}
      </div>
    </div>
  );
}
