import { useEffect, useState } from "react";
import { Check, LoaderCircle } from "lucide-react";
import type { OkiAnalysisStage } from "@/lib/oki-analysis-display";

const ORDER: OkiAnalysisStage[] = ["checking", "fetching", "writing", "saving"];

export function OkiAnalysisProgress({
  startedAt,
  stage,
  lang,
  publicAudit = false,
}: {
  startedAt: number;
  stage: OkiAnalysisStage;
  lang: "ru" | "en";
  publicAudit?: boolean;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.floor((now - startedAt) / 1000));
  const en = lang === "en";
  const time = Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
  const labels = en
    ? [
        "Checking the account",
        "Gathering Reels and stats",
        "Analyzing the content and writing the result",
        "Saving the result to this chat",
      ]
    : [
        "Проверяю выбранный аккаунт",
        "Собираю ролики и статистику",
        "Разбираю контент и готовлю выводы",
        "Сохраняю результат в чат",
      ];
  const active = ORDER.indexOf(stage);

  return (
    <div className="min-w-0 space-y-3" data-testid="oki-analysis-progress">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium text-foreground">
          {en ? "Analyzing the account" : "Разбираю аккаунт"}
        </span>
        <span
          className="tabular-nums text-sm text-muted-foreground"
          role="timer"
          aria-label={en ? "Elapsed time" : "Прошло времени"}
        >
          {time}
        </span>
      </div>
      {publicAudit ? (
        <div className="flex items-center gap-2 text-sm text-foreground" role="status">
          <LoaderCircle className="size-4 shrink-0 motion-safe:animate-spin" aria-hidden="true" />
          <span>{en ? "Reading the public profile" : "Смотрю открытые данные профиля"}</span>
        </div>
      ) : (
        <ol className="space-y-2 text-sm" aria-label={en ? "Analysis progress" : "Ход разбора"}>
          {labels.map((label, i) => (
            <li
              key={label}
              aria-current={i === active ? "step" : undefined}
              className={
                "flex min-w-0 items-center gap-2 " +
                (i === active ? "font-medium text-foreground" : "text-muted-foreground")
              }
            >
              {i < active ? (
                <Check className="size-4 shrink-0" aria-hidden="true" />
              ) : i === active ? (
                <LoaderCircle
                  className="size-4 shrink-0 motion-safe:animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <span
                  className="size-4 shrink-0 rounded-full border border-border"
                  aria-hidden="true"
                />
              )}
              <span className="break-words">{label}</span>
            </li>
          ))}
        </ol>
      )}
      <p className="text-xs leading-5 text-muted-foreground">
        {seconds >= 60
          ? en
            ? "This is taking longer than usual. The result will appear here as soon as it is ready."
            : "Разбор занимает больше времени, чем обычно. Результат появится здесь, как только будет готов."
          : en
            ? "Usually takes up to a minute. The result will appear here."
            : "Обычно это занимает до минуты. Результат появится здесь."}
      </p>
    </div>
  );
}
