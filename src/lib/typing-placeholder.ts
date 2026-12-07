import { useEffect, useState } from "react";

type Phase = "type" | "hold" | "erase" | "gap";
type State = { idx: number; len: number; phase: Phase };

export const TYPING_TIMING = { typeMs: 45, holdMs: 2400, eraseMs: 22, gapMs: 450 } as const;

/** Один шаг печати: печатаем по букве, держим, стираем по букве, пауза, следующая фраза. */
export function nextTypingState(s: State, phrases: readonly string[]): State {
  const text = phrases[s.idx] ?? "";
  switch (s.phase) {
    case "type":
      return s.len + 1 >= text.length ? { ...s, len: text.length, phase: "hold" } : { ...s, len: s.len + 1 };
    case "hold":
      return { ...s, phase: "erase" };
    case "erase":
      return s.len <= 1 ? { ...s, len: 0, phase: "gap" } : { ...s, len: s.len - 1 };
    default:
      return { idx: (s.idx + 1) % Math.max(1, phrases.length), len: 0, phase: "type" };
  }
}

function delayFor(phase: Phase): number {
  const t = TYPING_TIMING;
  return phase === "type" ? t.typeMs : phase === "hold" ? t.holdMs : phase === "erase" ? t.eraseMs : t.gapMs;
}

/**
 * Циклично печатает примеры запросов в пустом поле. active=false (фокус, ввод) - стоп, строка пустая.
 * При «уменьшить анимацию» фразы просто сменяются целиком.
 */
export function useTypingPlaceholder(phrases: readonly string[], active: boolean): string {
  const [s, setS] = useState<State>({ idx: 0, len: 0, phase: "type" });
  const reduced =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false;
  useEffect(() => {
    if (!active || phrases.length === 0) return;
    const wait = reduced ? 3200 : delayFor(s.phase);
    const id = window.setTimeout(() => {
      if (reduced) setS((cur) => ({ idx: (cur.idx + 1) % phrases.length, len: 0, phase: "type" }));
      else setS((cur) => nextTypingState(cur, phrases));
    }, wait);
    return () => window.clearTimeout(id);
  }, [active, s, phrases, reduced]);
  if (!active || phrases.length === 0) return "";
  const text = phrases[s.idx] ?? "";
  return reduced ? text : text.slice(0, s.len);
}
