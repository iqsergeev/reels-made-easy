import { Button } from "@/components/ui/button";
import { Lead } from "./ChoiceChip";

const STEPS = [
  { n: "01", title: "Сортировка", note: "Сами разложим по сюжетам и уберём брак" },
  { n: "02", title: "Хуки под нишу", note: "Напишем по механикам из роликов-миллионников" },
  { n: "03", title: "Монтаж", note: "Соберём столько роликов, сколько нужно на период" },
];

const SOURCES = ["Телефон по QR-коду", "Google Диск", "Папка на компьютере"];

export function StartStep({ onStart }: { onStart: () => void }) {
  return (
    <>
      <h1 className="text-[32px] leading-tight">Новая партия Reels</h1>
      <Lead>
        Закинь видео — остальное сделаем сами: отсортируем, напишем хуки под твою нишу и смонтируем
        партию роликов на две недели вперёд.
      </Lead>

      <div className="mt-6 flex flex-col items-center gap-3 rounded-lg border-2 border-dashed border-input bg-stage px-6 py-12 text-center">
        <svg
          width="44"
          height="44"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="text-brand"
        >
          <path d="M12 16V4" />
          <path d="M7 9l5-5 5 5" />
          <path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
        </svg>
        <div className="font-display text-[19px] font-semibold">Перетащи сюда видео из галереи</div>
        <div className="text-sm text-muted-foreground">
          Прогулки, кафе, дорога, работа. Снимать ничего не нужно.
        </div>
        <Button variant="hero" size="xl" className="mt-2" onClick={onStart}>
          Выбрать файлы
        </Button>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2.5">
        <span className="text-sm text-muted-foreground">или подключить источник:</span>
        {SOURCES.map((s) => (
          <Button key={s} variant="secondary" size="lg" onClick={onStart}>
            {s}
          </Button>
        ))}
      </div>

      <div className="mt-9 grid max-w-[820px] gap-3 sm:grid-cols-3">
        {STEPS.map((s) => (
          <div key={s.n} className="rounded-lg border border-border bg-card p-5 shadow-card">
            <div className="font-display text-[13px] text-brand">{s.n}</div>
            <div className="mt-2 font-semibold">{s.title}</div>
            <div className="mt-1 text-sm text-muted-foreground">{s.note}</div>
          </div>
        ))}
      </div>
    </>
  );
}
