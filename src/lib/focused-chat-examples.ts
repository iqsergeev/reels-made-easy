import { useEffect, useRef, useState } from "react";

const CHAR_MS = 31;
const HOLD_MS = 850;
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

export function focusedExampleFrame(examples: readonly string[], elapsed: number) {
  let time = Math.max(0, elapsed);
  for (const phrase of examples) {
    const chars = Array.from(phrase);
    if (!chars.length) continue;
    const typing = (chars.length - 1) * CHAR_MS;
    if (time < typing) {
      const visible = 1 + Math.floor(time / CHAR_MS);
      return { text: chars.slice(0, visible).join(""), delay: visible * CHAR_MS - time };
    }
    if (time < typing + HOLD_MS) return { text: phrase, delay: typing + HOLD_MS - time };
    time -= typing + HOLD_MS;
  }
  return null;
}

/** Один проход по примерам, только до первого взаимодействия с новым полем. */
export function useFocusedChatExamples(
  examples: readonly string[],
  chatKey: string | null,
  stop: boolean,
): string | null {
  const [frame, setFrame] = useState<{ chatKey: string; text: string } | null>(null);
  const plays = useRef(new Map<string, { startedAt: number; done: boolean }>());

  useEffect(() => {
    if (chatKey === null) return;
    const media = window.matchMedia?.(REDUCED_MOTION);
    const play = plays.current.get(chatKey) ?? { startedAt: performance.now(), done: false };
    plays.current.set(chatKey, play);
    let timer: number | undefined;

    const tick = () => {
      if (timer !== undefined) window.clearTimeout(timer);
      const current =
        stop || media?.matches || play.done
          ? null
          : focusedExampleFrame(examples, performance.now() - play.startedAt);
      if (!current) {
        play.done = true;
        setFrame(null);
        return;
      }
      setFrame((prev) =>
        prev?.chatKey === chatKey && prev.text === current.text
          ? prev
          : { chatKey, text: current.text },
      );
      timer = window.setTimeout(tick, Math.max(1, current.delay));
    };

    tick();
    media?.addEventListener?.("change", tick);
    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
      media?.removeEventListener?.("change", tick);
    };
  }, [chatKey, examples, stop]);

  return !stop && chatKey !== null && frame?.chatKey === chatKey ? frame.text : null;
}
