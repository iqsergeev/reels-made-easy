import { useEffect, useState } from "react";
import { ChevronsDown, Zap } from "lucide-react";
import { useContent } from "@/lib/landing-content";
import s13 from "@/assets/demo-shot-13.jpg.asset.json";
import s21 from "@/assets/demo-shot-21.jpg.asset.json";
import s31 from "@/assets/demo-shot-31.jpg.asset.json";

const BACKINGS = [s13, s21, s31].map((s) => s.url);

/** В примере 10 хуков на 3 подложках: каждая пара даёт один ролик, всего 30. */
const HOOK_COUNT = 10;
const BACKING_COUNT = 3;
const TOTAL = HOOK_COUNT * BACKING_COUNT;
const SLOTS = TOTAL;
const VISIBLE_HOOKS = 4;

export function ReelsDemo() {
  const [tick, setTick] = useState(0);
  const c = useContent();
  const HOOKS = c.hooks.slice(0, HOOK_COUNT);

  useEffect(() => {
    const id = setInterval(() => setTick((t) => (t >= TOTAL + 8 ? 0 : t + 1)), 180);
    return () => clearInterval(id);
  }, []);

  const count = Math.min(tick, TOTAL);
  const progress = Math.round((count / TOTAL) * 100);
  const shown = Math.min(SLOTS, Math.round((count / TOTAL) * SLOTS));
  const step = Math.floor(tick / 3);

  return (
    <div className="bg-stage rounded-[2rem] border border-border p-4 shadow-soft sm:p-8">
      {/* Inputs */}
      <div className="grid grid-cols-2 gap-3 sm:gap-5">
        <div className="relative overflow-hidden rounded-2xl border border-border bg-card p-3 text-center shadow-card sm:p-5">
          <h3 className="font-display text-lg font-bold sm:text-2xl">{c.demoHooks}</h3>
          <p className="mt-1 text-[10px] uppercase tracking-wide text-muted-foreground sm:text-xs">
            {c.demoHooksSub}
          </p>
          <div className="relative mt-3 h-28 sm:h-36">
            {Array.from({ length: VISIBLE_HOOKS }).map((_, i) => {
              const hook = HOOKS[(step + i) % HOOKS.length];
              const active = i === 0;
              return (
                <div
                  key={i}
                  className={`absolute inset-x-[4%] rounded-lg border border-border bg-background px-2 py-1.5 text-[10px] leading-tight shadow-card transition-all duration-500 sm:text-xs ${
                    active ? "z-10 scale-105 border-peach" : "opacity-80"
                  }`}
                  style={{
                    top: `${i * 24}%`,
                    transform: `rotate(${(i % 2 ? 1 : -1) * (active ? 0 : 2)}deg)`,
                  }}
                >
                  ↗ {hook}
                </div>
              );
            })}
          </div>
        </div>
        <div className="relative overflow-hidden rounded-2xl border border-border bg-card p-3 text-center shadow-card sm:p-5">
          <h3 className="font-display text-lg font-bold sm:text-2xl">{c.demoBacks}</h3>
          <p className="mt-1 text-[10px] uppercase tracking-wide text-muted-foreground sm:text-xs">
            {c.demoBacksSub}
          </p>
          <div className="relative mt-3 flex h-28 items-center justify-center sm:h-36">
            {BACKINGS.map((src, i) => {
              const lift = (step + i) % BACKING_COUNT === 0;
              return (
                <img
                  key={src}
                  src={src}
                  alt=""
                  width={180}
                  height={320}
                  className={`absolute aspect-[9/16] h-24 rounded-md border-2 border-card object-cover shadow-card transition-transform duration-500 sm:h-32 ${lift ? "z-10" : ""}`}
                  style={{
                    transform: `translateX(${(i - 1) * 38}%) translateY(${lift ? -8 : 0}px) rotate(${(i - 1) * 7}deg)`,
                  }}
                />
              );
            })}
          </div>
          <p className="mt-2 text-[11px] leading-snug text-foreground sm:text-sm">{c.demoBacksNote}</p>
        </div>
      </div>

      <ChevronsDown aria-hidden="true" className="mx-auto my-3 size-6 animate-bounce text-brand" />

      {/* Machine */}
      <div className="mx-auto max-w-lg rounded-3xl bg-ink px-6 py-6 text-center text-ink-foreground shadow-soft">
        <Zap aria-hidden="true" className="mx-auto size-7 animate-pulse text-brand" />
        <p className="mt-2 font-display text-3xl font-extrabold sm:text-4xl">{c.demoTitle}</p>
        <p className="text-sm text-ink-foreground/70">{c.demoBy}</p>
        <div className="mx-auto mt-4 h-2 max-w-sm overflow-hidden rounded-full bg-ink-foreground/20">
          <div
            className="h-full bg-peach-gradient transition-[width] duration-200"
            style={{ width: `${progress}%` }}
          />
        </div>
        <p className="mt-3 text-sm uppercase tracking-widest text-ink-foreground/80">
          {count >= TOTAL ? c.demoDone : c.demoWorking}
        </p>
      </div>

      <ChevronsDown aria-hidden="true" className="mx-auto my-3 size-6 animate-bounce text-brand" />

      {/* Output: 10 хуков × 3 подложки, каждая пара один раз. В ряду: хук A на трёх подложках, затем хук B. */}
      <div className="mx-auto grid max-w-2xl grid-cols-6 gap-1.5 sm:gap-2">
        {Array.from({ length: SLOTS }).map((_, i) => {
          const hookIndex = Math.floor(i / BACKING_COUNT) % HOOKS.length;
          const backingIndex = i % BACKING_COUNT;
          return (
            <div
              key={i}
              className="relative aspect-[9/16] overflow-hidden rounded-md border border-border bg-muted shadow-card"
            >
              <img
                src={BACKINGS[backingIndex]}
                alt=""
                width={180}
                height={320}
                loading="lazy"
                className={`absolute inset-0 h-full w-full object-cover transition-all duration-500 ${
                  i < shown ? "scale-100 opacity-100" : "scale-110 opacity-0"
                }`}
              />
              <span
                className={`absolute inset-x-0.5 bottom-[18%] rounded-sm bg-card/90 px-0.5 text-center text-[5px] font-bold leading-tight text-card-foreground transition-opacity duration-500 sm:text-[7px] ${
                  i < shown ? "opacity-100" : "opacity-0"
                }`}
              >
                {HOOKS[hookIndex]}
              </span>
            </div>
          );
        })}
      </div>

      <div className="mt-5 flex items-center justify-center gap-4">
        <span className="w-24 text-right font-display text-5xl font-extrabold tabular-nums text-brand sm:text-6xl">
          {count}
        </span>
        <span className="text-left text-base leading-snug text-muted-foreground sm:text-lg">
          {c.demoCount[0]}
          <br />
          {c.demoCount[1]}
        </span>
      </div>
      <p className="mt-4 text-center text-xs text-muted-foreground">{c.demoNote}</p>
    </div>
  );
}
