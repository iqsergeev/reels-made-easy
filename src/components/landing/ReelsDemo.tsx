import { useEffect, useState } from "react";
import { ChevronsDown, Zap } from "lucide-react";
import { useContent } from "@/lib/landing-content";
import s13 from "@/assets/demo-shot-13.jpg.asset.json";
import s15 from "@/assets/demo-shot-15.jpg.asset.json";
import s17 from "@/assets/demo-shot-17.jpg.asset.json";
import s19 from "@/assets/demo-shot-19.jpg.asset.json";
import s21 from "@/assets/demo-shot-21.jpg.asset.json";
import s23 from "@/assets/demo-shot-23.jpg.asset.json";
import s26 from "@/assets/demo-shot-26.jpg.asset.json";
import s29 from "@/assets/demo-shot-29.jpg.asset.json";
import s31 from "@/assets/demo-shot-31.jpg.asset.json";
import s34 from "@/assets/demo-shot-34.jpg.asset.json";
import s37 from "@/assets/demo-shot-37.jpg.asset.json";
import s40 from "@/assets/demo-shot-40.jpg.asset.json";

const SHOTS = [s13, s15, s17, s19, s21, s23, s26, s29, s31, s34, s37, s40].map((s) => s.url);

/** Сколько готовых роликов в примере: один хук на каждую подложку, не произведение. */
const TOTAL = 30;
const SLOTS = 24;

export function ReelsDemo() {
  const [tick, setTick] = useState(0);
  const c = useContent();
  const HOOKS = c.hooks;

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
            {HOOKS.slice(0, 4).map((h, i) => {
              const active = (step + i) % 4 === 0;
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
                  ↗ {h}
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
            {[0, 1, 2, 3, 4].map((i) => {
              const src = SHOTS[(step + i) % SHOTS.length];
              const lift = (step + i) % 5 === 0;
              return (
                <img
                  key={i}
                  src={src}
                  alt=""
                  width={180}
                  height={320}
                  className={`absolute aspect-[9/16] h-24 rounded-md border-2 border-card object-cover shadow-card transition-transform duration-500 sm:h-32 ${lift ? "z-10" : ""}`}
                  style={{
                    transform: `translateX(${(i - 2) * 30}%) translateY(${lift ? -8 : 0}px) rotate(${(i - 2) * 5}deg)`,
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

      {/* Output */}
      <div className="mx-auto grid max-w-2xl grid-cols-6 gap-1.5 sm:gap-2">
        {Array.from({ length: SLOTS }).map((_, i) => (
          <div
            key={i}
            className="relative aspect-[9/16] overflow-hidden rounded-md border border-border bg-muted shadow-card"
          >
            <img
              src={SHOTS[(i * 5) % SHOTS.length]}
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
              {HOOKS[i % HOOKS.length]}
            </span>
          </div>
        ))}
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
