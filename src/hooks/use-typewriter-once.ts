import { useEffect, useRef, useState } from "react";

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Один раз «печатает» текст по символу, дальше держит его полным и статичным.
 * Без цикла и стирания. stop=true (фокус или ввод) - сразу полный текст.
 * Смена текста (другая группа моделей) показывается сразу полностью, без повторной печати.
 */
export function useTypewriterOnce(text: string, stop = false, stepMs = 35): string {
  const doneRef = useRef(false);
  const [shown, setShown] = useState(() => (prefersReducedMotion() ? text : ""));

  useEffect(() => {
    if (doneRef.current || stop || prefersReducedMotion()) {
      doneRef.current = true;
      setShown(text);
      return;
    }
    let i = 0;
    const id = setInterval(() => {
      i += 1;
      setShown(text.slice(0, i));
      if (i >= text.length) {
        doneRef.current = true;
        clearInterval(id);
      }
    }, stepMs);
    return () => clearInterval(id);
  }, [text, stop, stepMs]);

  return shown;
}
