import { useEffect, useState } from "react";
import frame1 from "@/assets/frame-1.jpg";
import frame2 from "@/assets/frame-2.jpg";
import frame3 from "@/assets/frame-3.jpg";
import frame4 from "@/assets/frame-4.jpg";

export const FRAMES = [frame1, frame2, frame3, frame4];

export const HOOKS = [
  "Ты всё ещё снимаешь говорящую голову?",
  "Вот почему твои рилс не смотрят",
  "Секрет — в первых двух секундах",
  "Один кадр. Десять роликов.",
  "Сохрани, чтобы не потерять",
  "Твой архив — это контент",
  "Меньше монтажа, больше охватов",
  "Я перестала делать это вручную",
];

const TOTAL = 30;

export function ReelsDemo() {
  const [count, setCount] = useState(0);
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      setCount((c) => (c >= TOTAL ? 0 : c + 1));
    }, 260);
    return () => clearInterval(id);
  }, [playing]);

  const progress = Math.round((count / TOTAL) * 100);

  return (
    <div className="bg-stage rounded-[2rem] border border-border p-4 shadow-soft sm:p-8">
      <div className="grid gap-4 text-left lg:grid-cols-[1fr_auto_1.2fr] lg:items-center lg:gap-8">
        {/* Inputs */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-1">
          <div className="rounded-2xl border border-border bg-card p-4 shadow-card">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Хуки</h3>
              <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-bold">30</span>
            </div>
            <ul className="mt-3 space-y-1.5">
              {HOOKS.slice(0, 4).map((h, i) => (
                <li
                  key={h}
                  className={`truncate rounded-lg bg-muted px-2 py-1 text-[11px] text-muted-foreground transition-all ${
                    i === count % 4 ? "bg-accent text-foreground" : ""
                  }`}
                >
                  ↗ {h}
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-2xl border border-border bg-card p-4 shadow-card">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Подложки</h3>
              <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-bold">30</span>
            </div>
            <div className="mt-3 grid grid-cols-4 gap-1.5">
              {FRAMES.map((f, i) => (
                <img
                  key={f}
                  src={f}
                  alt=""
                  width={608}
                  height={1088}
                  className={`aspect-[9/16] w-full rounded-md object-cover ring-2 transition-shadow ${
                    i === count % 4 ? "ring-peach" : "ring-transparent"
                  }`}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Machine */}
        <div className="mx-auto w-full max-w-xs rounded-3xl border border-border bg-card p-3 shadow-soft lg:w-64">
          <div className="flex items-center gap-2 rounded-2xl bg-secondary px-3 py-2.5">
            <span className="size-2 animate-pulse rounded-full bg-peach" />
            <span className="eyebrow text-[10px]">Монтирую рилс</span>
          </div>
          <div className="mt-3 rounded-2xl bg-ink p-4 text-ink-foreground">
            <p className="font-display text-lg font-bold leading-tight">
              ШАЙТАН-
              <br />
              МАШИНА
            </p>
            <div className="mt-3 flex h-8 items-end gap-1">
              {[0, 1, 2, 3, 4, 5].map((b) => (
                <span
                  key={b}
                  className="w-1.5 rounded-full bg-ink-foreground/70 transition-all duration-200"
                  style={{ height: `${20 + ((count * (b + 3)) % 80)}%` }}
                />
              ))}
            </div>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted">
            <div className="h-full bg-peach-gradient transition-all" style={{ width: `${progress}%` }} />
          </div>
          <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
            <span>{progress}%</span>
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              className="font-semibold text-foreground hover:text-peach"
            >
              {playing ? "Ⅱ Пауза" : "▶ Играть"}
            </button>
          </div>
        </div>

        {/* Output */}
        <div className="rounded-2xl border border-border bg-card p-4 shadow-card">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Готовые рилс</h3>
            <span className="rounded-full bg-peach px-2 py-0.5 text-xs font-bold text-peach-foreground">
              {count}
            </span>
          </div>
          <div className="mt-3 grid grid-cols-6 gap-1.5 sm:grid-cols-10 lg:grid-cols-6">
            {Array.from({ length: TOTAL }).map((_, i) => (
              <div key={i} className="relative aspect-[9/16] overflow-hidden rounded-md bg-muted">
                <img
                  src={FRAMES[i % 4]}
                  alt=""
                  width={608}
                  height={1088}
                  className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ${
                    i < count ? "opacity-100" : "opacity-0"
                  }`}
                />
                {i < count && (
                  <span className="absolute inset-x-0.5 top-1/3 rounded-sm bg-card/90 px-0.5 text-center text-[5px] font-bold leading-tight">
                    {HOOKS[i % HOOKS.length]}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
      <p className="mt-5 text-center text-xs text-muted-foreground">
        Демонстрация сборки: 30 хуков × 30 подложек.
      </p>
    </div>
  );
}
