import { createRoot } from "react-dom/client";
import "@/styles.css";
import { HookStatText } from "@/components/cabinet/HookStatText";
import { hookForVideo } from "@/lib/hook-text";

const samples = [
  "Эта ошибка старит на семь лет",
  "девяносто процентов клиентов уходят",
  "Ролик за десять минут",
  "seven years in the same job",
  "ninety percent already tried this",
  "Done in ten minutes",
  "Эту квартиру смотрели сорок раз. Почему не купили",
  "Как мы сбили цену на миллион",
  "10k подписчиков за месяц",
  "90%",
];

function PhoneCard({ text, width }: { text: string; width: number }) {
  const compact = width < 120;
  return (
    <div
      className={
        compact
          ? "relative shrink-0 overflow-hidden rounded-md bg-gradient-to-b from-neutral-700 to-neutral-900"
          : "relative shrink-0 overflow-hidden rounded-md bg-gradient-to-b from-neutral-700 to-neutral-900"
      }
      style={{ width, aspectRatio: "9 / 16" }}
      data-testid="hook-card"
    >
      <div
        className={
          compact
            ? "absolute inset-x-1 top-1/2 -translate-y-1/2 overflow-hidden rounded bg-black/55 p-1 text-center text-[9px] font-semibold leading-tight text-white shadow-[0_1px_8px_rgba(0,0,0,0.85)]"
            : "absolute inset-x-2 top-1/2 -translate-y-1/2 overflow-hidden rounded-md bg-black/55 p-2 text-center text-[13px] font-semibold leading-snug text-white shadow-[0_1px_8px_rgba(0,0,0,0.85)]"
        }
      >
        <HookStatText text={hookForVideo(text)} />
      </div>
    </div>
  );
}

function App() {
  return (
    <main className="min-h-screen overflow-x-hidden bg-background p-4 text-foreground" data-testid="hook-cards-page">
      <h1 className="text-lg font-semibold">Карточки хуков в сборке</h1>
      <p className="mt-1 max-w-[640px] text-sm text-muted-foreground">
        Слева - как в «Цехе» (миниатюра заготовки). Справа - как в предпросмотре хуков.
      </p>
      <div className="mt-4 grid min-w-0 gap-4">
        {samples.map((text) => (
          <div
            key={text}
            className="flex min-w-0 items-start gap-3 overflow-hidden rounded-lg border border-border bg-card p-3"
            data-testid="hook-row"
          >
            <PhoneCard text={text} width={96} />
            <PhoneCard text={text} width={160} />
            <p className="min-w-0 flex-1 text-sm leading-snug">
              <span className="block text-xs text-muted-foreground">было</span>
              {text}
            </p>
          </div>
        ))}
      </div>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
