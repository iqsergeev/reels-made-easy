import { useEffect } from "react";

/** Locks page (document) scroll while active, incl. iOS Safari; restores styles and scroll position on release. */
export function useLockDocumentScroll(active: boolean) {
  useEffect(() => {
    if (!active || typeof document === "undefined") return;
    const html = document.documentElement;
    const body = document.body;
    const scrollY = window.scrollY || 0;
    const prev = {
      htmlOverflow: html.style.overflow,
      htmlOverscroll: html.style.overscrollBehavior,
      bodyOverflow: body.style.overflow,
      bodyOverscroll: body.style.overscrollBehavior,
      bodyPosition: body.style.position,
      bodyTop: body.style.top,
      bodyWidth: body.style.width,
    };
    html.style.overflow = "hidden";
    html.style.overscrollBehavior = "none";
    body.style.overflow = "hidden";
    body.style.overscrollBehavior = "none";
    body.style.position = "fixed";
    body.style.top = `-${scrollY}px`;
    body.style.width = "100%";
    return () => {
      html.style.overflow = prev.htmlOverflow;
      html.style.overscrollBehavior = prev.htmlOverscroll;
      body.style.overflow = prev.bodyOverflow;
      body.style.overscrollBehavior = prev.bodyOverscroll;
      body.style.position = prev.bodyPosition;
      body.style.top = prev.bodyTop;
      body.style.width = prev.bodyWidth;
      try { window.scrollTo(0, scrollY); } catch { /* jsdom */ }
    };
  }, [active]);
}
