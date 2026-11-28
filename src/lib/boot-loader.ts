import type { Lang } from "@/lib/i18n";
import { YOUTUBE_CUTS_ENABLED } from "@/lib/features";

/**
 * Строки экрана загрузки кабинета: только то, что сервис реально делает.
 * Короткое тире «-» здесь не нужно; «направление», не «ниша»; без слова «партия».
 */
export const BOOT_LOADER_LINES = {
  ru: [
    "Собираю ролики из твоих подложек",
    "Пишу хуки под твоё направление",
    "Ставлю ролики в медиаплан",
    "Публикую в Instagram и TikTok",
    "Режу видео с YouTube на клипы",
    "Делаю охватные ролики по шаблонам",
  ],
  en: [
    "Assembling reels from your backings",
    "Writing hooks for your direction",
    "Adding reels to your media plan",
    "Publishing to Instagram and TikTok",
    "Cutting YouTube videos into clips",
    "Making reach reels from templates",
  ],
} as const;

/** Строки заставки, которые реально показываем: скрытые функции убираем, исходный список не трогаем. */
export function visibleBootLoaderLines(
  lang: Lang,
  youtubeCutsEnabled = YOUTUBE_CUTS_ENABLED,
): readonly string[] {
  const lines = BOOT_LOADER_LINES[lang];
  if (youtubeCutsEnabled) return lines;
  return lines.filter((line) => !/YouTube/i.test(line));
}

export const BOOT_LOADER_BRAND = {
  ru: "Хитрые Reels",
  en: "Clever Reels",
} as const;

/** Задержка появления, чтобы быстрая загрузка не вспыхивала экраном. */
export const BOOT_LOADER_TIMING = {
  showDelayMs: 300,
  typeMs: 36,
  holdMs: 1400,
  eraseMs: 18,
  gapMs: 280,
  reducedRotateMs: 2500,
} as const;

export type BootLoaderPhase = "delay" | "typing" | "hold" | "erasing" | "gap";

export type BootLoaderState = {
  index: number;
  chars: number;
  phase: BootLoaderPhase;
  wait: number;
};

export function initialBootLoaderState(timing = BOOT_LOADER_TIMING): BootLoaderState {
  return { index: 0, chars: 0, phase: "delay", wait: timing.showDelayMs };
}

export function bootLoaderVisible(state: BootLoaderState): boolean {
  return state.phase !== "delay";
}

export function bootLoaderText(lines: readonly string[], state: BootLoaderState): string {
  const line = lines[state.index] ?? "";
  return line.slice(0, Math.max(0, Math.min(state.chars, line.length)));
}

export function prefersReducedMotion(): boolean {
  try {
    return Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
  } catch {
    return false;
  }
}

export function isCabinetPath(pathname: string): boolean {
  const path = pathname.replace(/\/+$/, "") || "/";
  return path === "/cabinet" || path.startsWith("/cabinet/");
}

/** Страховка: экран загрузки никогда не висит дольше этого. */
export const BOOT_LOADER_MAX_MS = 20000;

/** Что HTML-заставка публикует о себе в window, чтобы React продолжил с того же места. */
export type BootLoaderShellInfo = {
  start: number;
  visible: boolean;
  index: number;
  chars: number;
  phase: BootLoaderPhase;
};

declare global {
  interface Window {
    __bootLoaderShell?: BootLoaderShellInfo | undefined;
  }
}

/**
 * Состояние «кабинет ещё не готов». Заставка держится, пока кто-то держит загрузку:
 * первая загрузка /cabinet, проверка входа, данные кабинета и чата. Снимает её кабинет,
 * когда всё отрисовано, переход на другую страницу или страховка по времени.
 */
type BootGate = { pending: boolean; since: number };
let gate: BootGate | null = null;
const gateListeners = new Set<() => void>();

function nowMs(): number {
  return typeof performance !== "undefined" && performance.now ? performance.now() : Date.now();
}

function readGate(): BootGate {
  if (!gate) {
    const path = typeof window !== "undefined" ? window.location?.pathname ?? "" : "";
    const shellStart = typeof window !== "undefined" ? window.__bootLoaderShell?.start : undefined;
    gate = { pending: isCabinetPath(path), since: shellStart ?? nowMs() };
  }
  return gate;
}

function setGate(pending: boolean) {
  const cur = readGate();
  if (cur.pending === pending) return;
  gate = { pending, since: pending ? nowMs() : cur.since };
  for (const fn of gateListeners) fn();
}

export function subscribeBootGate(fn: () => void): () => void {
  gateListeners.add(fn);
  return () => {
    gateListeners.delete(fn);
  };
}

export function bootPending(): boolean {
  if (typeof window === "undefined") return false;
  return readGate().pending;
}

export function bootPendingSince(): number {
  return readGate().since;
}

/** Держать заставку: кабинет начал грузиться. */
export function holdBoot() {
  if (typeof window === "undefined") return;
  setGate(true);
}

/** Снять заставку: кабинет готов, ошибка, ушли со страницы или сработала страховка. */
export function releaseBoot() {
  if (typeof window === "undefined") return;
  setGate(false);
  window.__bootLoaderShell = undefined;
  if (typeof document !== "undefined") {
    window.dispatchEvent(new Event("boot-loader-done"));
    hideBootLoaderElement(document.getElementById("boot-loader"));
  }
}

/** Только для тестов. */
export function resetBootGateForTests(pending = false) {
  gate = { pending, since: nowMs() };
  for (const fn of gateListeners) fn();
}

function lineLen(lines: readonly string[], index: number): number {
  const count = lines.length;
  if (count <= 0) return 0;
  const line = lines[normalizeBootLoaderIndex(index, count)];
  return line?.length ?? 0;
}

/** Продвигает печать / паузу / стирание. dt может быть больше одного шага. */
export function stepBootLoader(
  state: BootLoaderState,
  dt: number,
  lines: readonly string[],
  reduced = false,
  timing = BOOT_LOADER_TIMING,
): BootLoaderState {
  let { index, chars, phase, wait } = state;
  let left = Math.max(0, dt);
  const count = lines.length;

  while (left > 0) {
    const len = lineLen(lines, index);
    if (phase === "delay") {
      if (left < wait) {
        wait -= left;
        left = 0;
        break;
      }
      left -= wait;
      if (reduced) {
        chars = len;
        phase = "hold";
        wait = timing.reducedRotateMs;
      } else {
        chars = 0;
        phase = "typing";
        wait = timing.typeMs;
      }
      continue;
    }
    if (phase === "typing") {
      if (chars >= len) {
        phase = "hold";
        wait = timing.holdMs;
        continue;
      }
      if (left < wait) {
        wait -= left;
        left = 0;
        break;
      }
      left -= wait;
      chars += 1;
      if (chars >= len) {
        phase = "hold";
        wait = timing.holdMs;
      } else {
        wait = timing.typeMs;
      }
      continue;
    }
    if (phase === "hold") {
      if (left < wait) {
        wait -= left;
        left = 0;
        break;
      }
      left -= wait;
      if (reduced) {
        index = normalizeBootLoaderIndex(index + 1, count || 1);
        chars = lineLen(lines, index);
        wait = timing.reducedRotateMs;
        continue;
      }
      phase = "erasing";
      wait = timing.eraseMs;
      continue;
    }
    if (phase === "erasing") {
      if (chars <= 0) {
        phase = "gap";
        wait = timing.gapMs;
        continue;
      }
      if (left < wait) {
        wait -= left;
        left = 0;
        break;
      }
      left -= wait;
      chars -= 1;
      if (chars <= 0) {
        phase = "gap";
        wait = timing.gapMs;
      } else {
        wait = timing.eraseMs;
      }
      continue;
    }
    // gap
    if (left < wait) {
      wait -= left;
      left = 0;
      break;
    }
    left -= wait;
    index = normalizeBootLoaderIndex(index + 1, count || 1);
    chars = 0;
    phase = "typing";
    wait = timing.typeMs;
  }

  return { index, chars, phase, wait };
}

/** После полного круга индекс снова 0, длина строки берётся уже по новому индексу. */
export function normalizeBootLoaderIndex(index: number, lineCount: number): number {
  if (lineCount <= 0) return 0;
  const n = index % lineCount;
  return n < 0 ? n + lineCount : n;
}

export const BOOT_LOADER_CSS = `#boot-loader,#boot-loader-react{position:fixed;inset:0;z-index:120;display:flex;flex-direction:column;align-items:center;justify-content:center;width:100%;min-height:100dvh;background:var(--background,#0a0a0a);color:var(--foreground,#f5f5f5);font-family:Inter,ui-sans-serif,system-ui,sans-serif;padding:0 1.5rem;opacity:0;pointer-events:none;-webkit-font-smoothing:antialiased}#boot-loader.boot-loader-visible,#boot-loader-react.boot-loader-visible{opacity:1;pointer-events:auto}#boot-loader[hidden],#boot-loader[data-boot-done],#boot-loader-react[hidden],#boot-loader-react[data-boot-done]{display:none!important;opacity:0;pointer-events:none}:root[data-theme="light"] #boot-loader,:root[data-theme="light"] #boot-loader-react{background:var(--background,#ffffff);color:var(--foreground,#111111)}.boot-loader-brand{font-weight:700;letter-spacing:-0.025em;font-size:1.5rem;line-height:1.2}.boot-loader-brand i{font-style:normal}.boot-loader-linebox{margin-top:2rem;min-height:2.75rem;max-width:22rem;width:100%;text-align:center;font-size:1rem;line-height:1.375;color:var(--muted-foreground,#a3a3a3)}:root[data-theme="light"] .boot-loader-linebox{color:var(--muted-foreground,#5f5f5f)}.boot-loader-caret{display:inline-block;width:2px;height:1em;margin-left:2px;vertical-align:-0.12em;background:currentColor;border-radius:1px;animation:boot-loader-blink 1s steps(1) infinite}@keyframes boot-loader-blink{0%,49%{opacity:1}50%,100%{opacity:0}}.boot-loader-sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}@media (prefers-reduced-motion:reduce){.boot-loader-caret{animation:none}}`;

export function hideBootLoaderElement(el: Element | null) {
  if (!el) return;
  el.setAttribute("hidden", "");
  el.setAttribute("data-boot-done", "");
  el.classList.remove("boot-loader-visible");
}

export function bootLoaderShellScript(lang: Lang): string {
  const lines = JSON.stringify([...visibleBootLoaderLines(lang)]);
  const timing = JSON.stringify({
    showDelayMs: BOOT_LOADER_TIMING.showDelayMs,
    typeMs: BOOT_LOADER_TIMING.typeMs,
    holdMs: BOOT_LOADER_TIMING.holdMs,
    eraseMs: BOOT_LOADER_TIMING.eraseMs,
    gapMs: BOOT_LOADER_TIMING.gapMs,
    reducedRotateMs: BOOT_LOADER_TIMING.reducedRotateMs,
  });
  // Не создаём новые узлы в <body>: разметка уже в оболочке, иначе React падает на гидратации.
  return `(function(){try{var path=(location.pathname||"").replace(/\\/+$/,"")||"/";var el=document.getElementById("boot-loader");if(!el)return;if(path!=="/cabinet"&&path.indexOf("/cabinet/")!==0)return;var T=${timing};var lines=${lines};var reduced=false;try{reduced=!!(window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches)}catch(e){}var lineEl=document.getElementById("boot-loader-line");var caret=document.getElementById("boot-loader-caret");var status=document.getElementById("boot-loader-status");var i=0,n=0,phase="delay",wait=T.showDelayMs,last=(typeof performance!=="undefined"&&performance.now)?performance.now():Date.now();var info={start:last,visible:false,index:0,chars:0,phase:"delay"};window.__bootLoaderShell=info;function done(){el.setAttribute("hidden","");el.setAttribute("data-boot-done","");el.classList.remove("boot-loader-visible")}window.addEventListener("boot-loader-done",done);setTimeout(done,${BOOT_LOADER_MAX_MS});function tick(now){if(!el.isConnected||el.hasAttribute("data-boot-done"))return;var dt=now-last;last=now;wait-=dt;if(phase==="delay"){if(wait<=0){el.removeAttribute("hidden");el.classList.add("boot-loader-visible");if(reduced){n=lines[i].length;phase="hold";wait=T.reducedRotateMs;if(status)status.textContent=lines[i];if(caret)caret.hidden=true}else{phase="typing";n=0;wait=T.typeMs;if(caret)caret.hidden=false}}}else if(phase==="typing"){while(wait<=0&&n<lines[i].length){n++;wait+=T.typeMs}if(n>=lines[i].length){phase="hold";wait=T.holdMs;if(status)status.textContent=lines[i]}}else if(phase==="hold"){if(wait<=0){if(reduced){i=(i+1)%lines.length;n=lines[i].length;wait=T.reducedRotateMs;if(status)status.textContent=lines[i]}else{phase="erasing";wait=T.eraseMs}}}else if(phase==="erasing"){while(wait<=0&&n>0){n--;wait+=T.eraseMs}if(n<=0){phase="gap";wait=T.gapMs}}else if(phase==="gap"){if(wait<=0){i=(i+1)%lines.length;n=0;phase="typing";wait=T.typeMs;if(status)status.textContent=""}}if(lineEl)lineEl.textContent=lines[i].slice(0,n);info.visible=phase!=="delay";info.index=i;info.chars=n;info.phase=phase;var raf=window.requestAnimationFrame||function(f){return window.setTimeout(function(){f(Date.now())},16)};raf(tick)}var start=window.requestAnimationFrame||function(f){return window.setTimeout(function(){f(Date.now())},16)};start(tick)}catch(e){}})();`;
}
