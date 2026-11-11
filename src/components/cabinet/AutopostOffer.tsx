import { Button } from "@/components/ui/button";
import { Lead } from "./ChoiceChip";

const FEATURES = [
  { title: "Выход по расписанию", note: "Сами подберём время под твою аудиторию" },
  { title: "Победивший хук", note: "Следующая партия соберётся вокруг него" },
  { title: "Ответ на кодовое слово", note: "Написал «РИЛС» — получил сообщение в директ" },
  { title: "Несколько аккаунтов", note: "У каждого своя ниша и свои хуки" },
];

/** Автопубликация — отдельная платная опция поверх монтажа. */
export function AutopostOffer({ onConnect }: { onConnect: () => void }) {
  return (
    <>
      <h1 className="text-[32px] leading-tight">Автопубликация</h1>
      <Lead>
        Подключи Instagram один раз — дальше партии будут выходить сами по календарю. Пробными
        Reels: их видят те, кто на тебя ещё не подписан, поэтому хуки можно тестировать без риска
        для ленты подписчиков.
      </Lead>

      <div className="mt-6 grid max-w-[760px] gap-3 sm:grid-cols-2">
        {FEATURES.map((f) => (
          <div key={f.title} className="rounded-lg border border-border bg-card p-5 shadow-card">
            <div className="font-semibold">{f.title}</div>
            <div className="mt-1 text-sm text-muted-foreground">{f.note}</div>
          </div>
        ))}
      </div>

      <div className="mt-6 flex max-w-[760px] flex-wrap items-center justify-between gap-4 rounded-lg border border-peach/60 bg-accent p-6">
        <div>
          <div className="font-display text-[28px] font-bold">
            590 ₽{" "}
            <span className="font-sans text-[15px] font-medium text-muted-foreground">
              / мес за аккаунт
            </span>
          </div>
          <div className="mt-1 text-[13px] text-muted-foreground">
            Нужен профессиональный аккаунт Instagram (Автор или Бизнес)
          </div>
        </div>
        <Button variant="hero" size="xl" onClick={onConnect}>
          Подключить Instagram
        </Button>
      </div>
    </>
  );
}
