import { useEffect, useRef, useState } from "react";
import { OkiFace, type OkiFaceState } from "@/components/cabinet/OkiFace";
import { cn } from "@/lib/utils";

/**
 * Демо-петля живого лица OKI для блока на главной (по записи владельца, отрезок 10-17 с):
 * лицо в покое (взгляды, моргание) -> глаза сжимаются, круг делится на три точки с бегущей волной ->
 * точки сливаются обратно в лицо, которое «говорит» (мягкий синтетический пульс) -> снова покой.
 * Звука на главной нет, поэтому пульс синтетический. Петля идёт, только пока блок виден на экране.
 * prefers-reduced-motion: лицо остаётся в покое (только моргание).
 */
export const OKI_LANDING_STEPS: ReadonlyArray<{ state: OkiFaceState; ms: number }> = [
  { state: "idle", ms: 5200 },
  { state: "thinking", ms: 3600 },
  { state: "speaking", ms: 3400 },
];

export function OkiLandingFace({ className }: { className?: string }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [reduce, setReduce] = useState(false);
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduce(mq.matches);
    sync();
    mq.addEventListener?.("change", sync);
    return () => mq.removeEventListener?.("change", sync);
  }, []);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) setVisible(e.isIntersecting);
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Вне экрана петля стоит: возвращаем лицо в покой, чтобы волна «думает» не шла за кадром при прокрутке остальных блоков.
  useEffect(() => {
    if (!visible && step !== 0) setStep(0);
  }, [visible, step]);

  useEffect(() => {
    if (!visible || reduce) return;
    const id = window.setTimeout(() => setStep((s) => (s + 1) % OKI_LANDING_STEPS.length), OKI_LANDING_STEPS[step]!.ms);
    return () => window.clearTimeout(id);
  }, [visible, reduce, step]);

  const state: OkiFaceState = reduce ? "idle" : OKI_LANDING_STEPS[step]!.state;

  return (
    <div
      ref={rootRef}
      className={cn("oki-landing-face relative aspect-square", className)}
      data-testid="oki-landing-face"
      data-state={state}
      data-visible={visible ? "true" : "false"}
    >
      <OkiFace
        fluid
        state={state}
        pulse={visible && !reduce ? "demo" : undefined}
        fill="var(--foreground)"
        cut="var(--background)"
        className="absolute inset-0"
      />
    </div>
  );
}
