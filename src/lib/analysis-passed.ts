import { useEffect, useState } from "react";

/** Пройден ли «Разбор аккаунта»: от этого зависит подпись раздела («Разобрать аккаунт» -> «База знаний о тебе»). */
export const ANALYSIS_PASSED_KEY = "xreels.analysisPassed";
export const ANALYSIS_PASSED_EVENT = "xreels:analysis-passed";

export type AnalysisLang = "ru" | "en";

export function isAnalysisPassed(
  a: { status?: string | null; brandProfile?: string | null } | null | undefined,
): boolean {
  if (!a) return false;
  return a.status === "completed" || Boolean(a.brandProfile && a.brandProfile.trim());
}

/** До прохождения - «Разобрать аккаунт», после - «База знаний о тебе». */
export function analysisSectionTitle(passed: boolean, lang: AnalysisLang = "ru"): string {
  if (lang === "en") return passed ? "Knowledge base about you" : "Audit Account";
  return passed ? "База знаний о тебе" : "Разобрать аккаунт";
}

export function readAnalysisPassed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(ANALYSIS_PASSED_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeAnalysisPassed(passed: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (passed) window.localStorage.setItem(ANALYSIS_PASSED_KEY, "1");
    else window.localStorage.removeItem(ANALYSIS_PASSED_KEY);
  } catch {
    /* приватный режим */
  }
  window.dispatchEvent(new Event(ANALYSIS_PASSED_EVENT));
}

export function useAnalysisPassed(): boolean {
  // Читаем сразу: иначе меню и заголовок на кадр показывают старое «Разобрать аккаунт».
  const [passed, setPassed] = useState(readAnalysisPassed);
  useEffect(() => {
    const sync = () => setPassed(readAnalysisPassed());
    sync();
    window.addEventListener(ANALYSIS_PASSED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(ANALYSIS_PASSED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  return passed;
}
