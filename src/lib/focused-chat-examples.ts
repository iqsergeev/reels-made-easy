import { useEffect, useState } from "react";

const CHAR_MS = 42;
const HOLD_MS = 1450;
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function exampleTimings(examples: readonly string[], holdMs: number) {
  return examples.filter(Boolean).map((text) => {
    const chars = Array.from(text);
    return { text, chars, typing: (chars.length - 1) * CHAR_MS, holdMs };
  });
}

function exampleFrame(phrases: ReturnType<typeof exampleTimings>, cycle: number, elapsed: number) {
  if (cycle === 0) return null;
  let time = Math.max(0, elapsed) % cycle;
  for (const { text, chars, typing, holdMs } of phrases) {
    if (time < typing) {
      const visible = 1 + Math.floor(time / CHAR_MS);
      return { text: chars.slice(0, visible).join(""), delay: visible * CHAR_MS - time };
    }
    if (time < typing + holdMs) return { text, delay: typing + holdMs - time };
    time -= typing + holdMs;
  }
  return null;
}

export function focusedExampleFrame(examples: readonly string[], elapsed: number, holdMs = HOLD_MS) {
  const phrases = exampleTimings(examples, holdMs);
  const cycle = phrases.reduce((sum, { typing, holdMs: hold }) => sum + typing + hold, 0);
  return exampleFrame(phrases, cycle, elapsed);
}

/** Во время ввода, IME и при сниженной анимации оставляем только обычный placeholder. */
export function useFocusedChatExamples(
  examples: readonly string[],
  chatKey: string | null,
  stop: boolean,
  holdMs = HOLD_MS,
): string | null {
  const [frame, setFrame] = useState<{ chatKey: string; text: string } | null>(null);

  useEffect(() => {
    if (chatKey === null || stop) {
      setFrame(null);
      return;
    }
    const media = window.matchMedia?.(REDUCED_MOTION);
    const phrases = exampleTimings(examples, holdMs);
    const cycle = phrases.reduce((sum, { typing, holdMs: hold }) => sum + typing + hold, 0);
    let startedAt = performance.now();
    let timer: number | undefined;
    const tick = () => {
      if (timer !== undefined) window.clearTimeout(timer);
      if (media?.matches || cycle === 0) {
        setFrame(null);
        return;
      }
      const current = exampleFrame(phrases, cycle, performance.now() - startedAt);
      if (!current) return;
      setFrame((prev) =>
        prev?.chatKey === chatKey && prev.text === current.text
          ? prev
          : { chatKey, text: current.text },
      );
      timer = window.setTimeout(tick, Math.max(1, current.delay));
    };
    const reset = () => {
      startedAt = performance.now();
      tick();
    };

    tick();
    media?.addEventListener?.("change", reset);
    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
      media?.removeEventListener?.("change", reset);
    };
  }, [chatKey, examples, holdMs, stop]);

  return !stop && chatKey !== null && frame?.chatKey === chatKey ? frame.text : null;
}
