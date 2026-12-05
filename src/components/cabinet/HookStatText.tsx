import { cn } from "@/lib/utils";
import { hookTextForCard, splitHookStats } from "@/lib/hook-stat";

/**
 * Текст хука в карточке сборки: числа-слова показываются цифрами,
 * цифра крупная и жирная, единица обычным шрифтом рядом.
 * На видео этот вид не идёт - там хук как сплошная строка из сохранённого текста.
 */
export function HookStatText({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  const parts = splitHookStats(hookTextForCard(text));
  return (
    <span
      className={cn("min-w-0 max-w-full break-words [overflow-wrap:anywhere]", className)}
      data-testid="hook-stat-text"
    >
      {parts.map((part, i) =>
        part.kind === "text" ? (
          <span key={i}>{part.value}</span>
        ) : (
          <span
            key={i}
            className="inline-flex max-w-full items-baseline whitespace-nowrap"
            data-testid="hook-stat"
            data-number={part.number}
            data-unit={part.unit}
          >
            <strong className="text-[1.35em] font-bold leading-none">{part.number}</strong>
            <span className="font-normal">
              {part.glue}
              {part.unit}
            </span>
          </span>
        ),
      )}
    </span>
  );
}
