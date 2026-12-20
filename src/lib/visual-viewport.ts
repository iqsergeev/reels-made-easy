import { useEffect } from "react";
import { isCabinetPath } from "@/lib/boot-loader";

/** Без фокуса в поле клавиатура считается открытой, только если съела больше стольких пикселей. Так прятанье панелей Safari не двигает оболочку. */
export const KEYBOARD_MIN_PX = 80;
/** Пока поле в фокусе, оболочка едет за visualViewport с первых пикселей анимации клавиатуры, без скачка на пороге 80 px. */
export const KEYBOARD_TRACK_PX = 12;

export type ViewportVars = { vvh: number; vvt: number; kbh: number; open: boolean };

/**
 * Видимая область над клавиатурой: высота, сдвиг сверху и сколько низа страницы закрыто клавиатурой.
 * Открыта ли клавиатура, решаем по innerHeight - height, а не по закрытой части: iOS сдвигает
 * видимую область вниз ровно на высоту клавиатуры, чтобы показать поле внизу, и закрытая часть
 * становится ~0. В 1.102 из-за этого кабинет считал клавиатуру закрытой и вставал во весь экран -
 * шапка уезжала, а чат «плыл».
 * editing - фокус в поле ввода: без него не считаем клавиатуру открытой (iOS 26 иногда
 * оставляет уменьшенную высоту после закрытия).
 */
export function viewportVars(
  innerHeight: number,
  vv: { height: number; offsetTop: number },
  editing = true,
): ViewportVars {
  const vvh = Math.round(vv.height);
  const vvt = Math.max(0, Math.round(vv.offsetTop));
  const kbh = Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop));
  // В фокусе порог маленький: иначе поле стоит внизу полного экрана, пока клавиатура выезжает, и потом резко прыгает вверх.
  const minPx = editing ? KEYBOARD_TRACK_PX : KEYBOARD_MIN_PX;
  const open = editing && innerHeight - vv.height > minPx;
  // Клавиатура закрыта - возвращаемся к обычной раскладке, без зазоров и застрявших сдвигов.
  return open ? { vvh, vvt, kbh, open } : { vvh: Math.round(innerHeight), vvt: 0, kbh: 0, open };
}

/**
 * Сброс window.scrollY в 0 нужен только кабинету: он на высоту экрана,
 * и после закрытия клавиатуры iOS страница не должна остаться сдвинутой.
 * На лендинге (и логине) тот же сброс ломает прокрутку на iPhone: Safari
 * и встроенный браузер шлют visualViewport.scroll на каждый жест, и страница
 * сразу возвращается наверх.
 */
export function shouldResetWindowScroll(
  pathname: string,
  keyboardOpen: boolean,
  chatDoc = false,
): boolean {
  return !keyboardOpen && !chatDoc && isCabinetPath(pathname);
}

/** Ширина, на которой кабинет - телефонная раскладка (как lg в Tailwind). */
export const PHONE_MEDIA = "(max-width: 1023px)";

/**
 * Чат на телефоне - обычный документ (data-chatdoc): страница прокручивается сама,
 * шапка и поле ввода sticky. Тут JS ничего не двигает и не сбрасывает прокрутку -
 * любое движение по visualViewport запаздывает за анимацией клавиатуры iOS 26 и даёт пустые полосы.
 */
export function isChatDoc(): boolean {
  if (typeof window === "undefined") return false;
  if (!document.documentElement.hasAttribute("data-chatdoc")) return false;
  return typeof window.matchMedia === "function"
    ? window.matchMedia(PHONE_MEDIA).matches
    : window.innerWidth < 1024;
}

const SCROLLABLE = /(auto|scroll|overlay)/;

/** Ближайший предок, который реально прокручивается по вертикали (с запасом по высоте содержимого). */
function scrollableAncestor(el: Element | null): HTMLElement | null {
  for (let n: Element | null = el; n && n !== document.documentElement; n = n.parentElement) {
    if (!(n instanceof HTMLElement)) continue;
    if (SCROLLABLE.test(getComputedStyle(n).overflowY) && n.scrollHeight > n.clientHeight + 1)
      return n;
  }
  return null;
}

/**
 * Пока открыта клавиатура iOS, любой вертикальный жест не по ленте двигает видимую область
 * внутри страницы: шапка уезжает за край, а поле ввода - под клавиатуру. Такой жест гасим.
 * dy - смещение пальца: вниз положительное. Лента (и любой прокручиваемый блок) работает как обычно,
 * но на её краю жест тоже гасим, чтобы он не «протекал» в страницу.
 */
export function shouldBlockTouchMove(target: EventTarget | null, dx: number, dy: number): boolean {
  if (Math.abs(dy) < Math.abs(dx) || dy === 0) return false;
  const el = target instanceof Element ? target : null;
  if (el?.closest("input, textarea, select, [contenteditable='true']")) return false;
  const box = scrollableAncestor(el);
  if (!box) return true;
  const atTop = box.scrollTop <= 0;
  const atBottom = box.scrollTop + box.clientHeight >= box.scrollHeight - 1;
  return (dy > 0 && atTop) || (dy < 0 && atBottom);
}

/**
 * Как ставить оболочку кабинета, пока открыта клавиатура:
 * - page (по умолчанию): position:absolute в координатах документа, top = visualViewport.pageTop.
 *   Видимое положение = top - pageTop = 0 всегда, как бы iOS ни делил сдвиг между прокруткой окна
 *   и offsetTop, и как бы ни вела себя position:fixed (в iOS 26 она съезжает при клавиатуре).
 * - fixed: position:fixed, top = offsetTop (так было в 1.102).
 * - fixed0: position:fixed, top = 0, страница прижимается к нулю window.scrollTo(0, 0).
 * Режим можно переключить в отладке (?vvdebug=1), чтобы сравнить на настоящем iPhone.
 */
export type VvMode = "page" | "fixed" | "fixed0";
export const VV_MODES: VvMode[] = ["page", "fixed", "fixed0"];
const VV_MODE_KEY = "vvmode";
const VV_DEBUG_KEY = "vvdebug";

export function readVvMode(): VvMode {
  try {
    const q = new URLSearchParams(window.location.search).get(VV_MODE_KEY);
    if (q && (VV_MODES as string[]).includes(q)) localStorage.setItem(VV_MODE_KEY, q);
    const v = localStorage.getItem(VV_MODE_KEY);
    return v && (VV_MODES as string[]).includes(v) ? (v as VvMode) : "page";
  } catch {
    return "page";
  }
}

export function setVvMode(mode: VvMode): void {
  try {
    localStorage.setItem(VV_MODE_KEY, mode);
  } catch {
    /* приватный режим - не страшно */
  }
}

/** Отладочная плашка: ?vvdebug=1 включает (запоминается), ?vvdebug=0 выключает. */
export function readVvDebug(): boolean {
  try {
    const q = new URLSearchParams(window.location.search).get(VV_DEBUG_KEY);
    if (q === "1") localStorage.setItem(VV_DEBUG_KEY, "1");
    if (q === "0") {
      localStorage.removeItem(VV_DEBUG_KEY);
      localStorage.removeItem(VV_MODE_KEY);
    }
    return localStorage.getItem(VV_DEBUG_KEY) === "1";
  } catch {
    return false;
  }
}

/** Сдвиг оболочки сверху для режима. pageTop - visualViewport.pageTop (или scrollY + offsetTop). */
export function shellShift(
  mode: VvMode,
  open: boolean,
  offsetTop: number,
  pageTop: number,
): number {
  if (!open) return 0;
  if (mode === "fixed") return Math.max(0, Math.round(offsetTop));
  if (mode === "fixed0") return 0;
  return Math.max(0, Math.round(pageTop));
}

/**
 * iOS Safari не уменьшает 100dvh под клавиатуру, а сдвигает видимую область.
 * Пишем в :root --vvh/--vvt/--kbh: кабинет занимает ровно видимую часть,
 * поле ввода стоит прямо над клавиатурой и возвращается вниз (с safe-area), когда она закрыта.
 */
export function useVisualViewportVars(pathname: string): void {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement;
    const mode = readVvMode();
    const debug = readVvDebug();
    let raf = 0;
    let badge: HTMLDivElement | null = null;
    const clear = () => {
      root.style.removeProperty("--vvh");
      root.style.removeProperty("--vvt");
      root.style.removeProperty("--kbh");
      root.removeAttribute("data-keyboard");
    };
    const now = () => {
      const onCabinet = isCabinetPath(window.location.pathname);
      if (!onCabinet) {
        // Ушли с кабинета: не держим его переменные и не трогаем прокрутку лендинга.
        clear();
        root.removeAttribute("data-cabinet");
        root.removeAttribute("data-vvmode");
        badge?.remove();
        badge = null;
        return;
      }
      // Кабинет - это окно во весь экран: сама страница не прокручивается (см. styles.css).
      root.setAttribute("data-cabinet", "");
      root.setAttribute("data-vvmode", mode);
      const ae = document.activeElement;
      const editing =
        !!ae &&
        ae instanceof Element &&
        !!ae.closest("input, textarea, select, [contenteditable='true']");
      const v = viewportVars(window.innerHeight, vv, editing);
      const chatDoc = isChatDoc();
      const pageTop = typeof vv.pageTop === "number" ? vv.pageTop : window.scrollY + vv.offsetTop;
      if (chatDoc) {
        // Документный чат: только отметка «клавиатура открыта» (убирает нижний safe-area у поля).
        root.style.removeProperty("--vvh");
        root.style.removeProperty("--vvt");
        root.style.removeProperty("--kbh");
        root.toggleAttribute("data-keyboard", v.open);
      } else if (v.open) {
        if (mode === "fixed0" && window.scrollY !== 0) window.scrollTo(0, 0);
        root.style.setProperty("--vvh", `${v.vvh}px`);
        root.style.setProperty("--vvt", `${shellShift(mode, true, vv.offsetTop, pageTop)}px`);
        root.style.setProperty("--kbh", `${v.kbh}px`);
        root.setAttribute("data-keyboard", "");
      } else {
        clear();
        // Клавиатура закрыта: страница возвращается на ноль, без пустых полос.
        if (
          shouldResetWindowScroll(window.location.pathname, false, chatDoc) &&
          window.scrollY !== 0
        ) {
          window.scrollTo(0, 0);
        }
      }
      if (debug) {
        if (!badge) {
          badge = document.createElement("div");
          badge.setAttribute("data-testid", "vv-debug");
          badge.style.cssText =
            "position:absolute;left:4px;top:0;z-index:2147483647;padding:4px 6px;border-radius:6px;background:rgba(220,0,90,.85);color:#fff;font:11px/1.3 ui-monospace,monospace;white-space:pre;pointer-events:auto";
          badge.addEventListener("click", () => {
            const next = VV_MODES[(VV_MODES.indexOf(mode) + 1) % VV_MODES.length]!;
            setVvMode(next);
            window.location.reload();
          });
          document.body.appendChild(badge);
        }
        // В координатах документа от верха видимой области: плашку видно при любом сдвиге iOS.
        badge.style.top = `${Math.round(pageTop) + 64}px`;
        const shell = document
          .querySelector("[data-testid=cabinet-shell]")
          ?.getBoundingClientRect();
        badge.textContent =
          `mode ${chatDoc ? "chatdoc" : mode} (тап - сменить)\n` +
          `innerH ${window.innerHeight}\n` +
          `vv.h ${Math.round(vv.height)}\n` +
          `vv.offTop ${Math.round(vv.offsetTop)}\n` +
          `vv.pageTop ${Math.round(pageTop)}\n` +
          `scrollY ${Math.round(window.scrollY)}\n` +
          `kb ${v.open ? v.kbh : 0}\n` +
          `--vvt ${root.style.getPropertyValue("--vvt") || 0}\n` +
          `shell.top ${shell ? Math.round(shell.top) : "-"}`;
      }
    };
    // Сразу (без ожидания кадра), чтобы оболочка не отставала от сдвига iOS, и ещё раз в кадре.
    const apply = () => {
      now();
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(now);
    };
    const late = () => window.setTimeout(apply, 120);
    const onFocusIn = (e: FocusEvent) => {
      const t = e.target;
      if (t instanceof Element && t.closest("input, textarea, [contenteditable='true']")) {
        apply();
        // iOS открывает клавиатуру с задержкой и анимацией: перепроверяем, когда она выехала.
        window.setTimeout(apply, 300);
        window.setTimeout(apply, 600);
      }
    };
    let startX = 0;
    let startY = 0;
    const onTouchStart = (e: TouchEvent) => {
      startX = e.touches[0]?.clientX ?? 0;
      startY = e.touches[0]?.clientY ?? 0;
    };
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 1 || !e.cancelable) return;
      if (!root.hasAttribute("data-keyboard") || !isCabinetPath(window.location.pathname)) return;
      if (isChatDoc()) return;
      const t = e.touches[0];
      if (!t) return;
      if (shouldBlockTouchMove(e.target, t.clientX - startX, t.clientY - startY))
        e.preventDefault();
    };
    apply();
    vv.addEventListener("resize", apply);
    vv.addEventListener("scroll", apply);
    window.addEventListener("focusout", late);
    window.addEventListener("orientationchange", late);
    window.addEventListener("chatdoc", apply);
    // Прокрутку окна не «прижимаем» к нулю, пока открыта клавиатура: в 1.102 это боролось со сдвигом iOS.
    window.addEventListener("scroll", apply, { passive: true });
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("touchstart", onTouchStart, { passive: true });
    document.addEventListener("touchmove", onTouchMove, { passive: false });
    return () => {
      cancelAnimationFrame(raf);
      badge?.remove();
      vv.removeEventListener("resize", apply);
      vv.removeEventListener("scroll", apply);
      window.removeEventListener("focusout", late);
      window.removeEventListener("orientationchange", late);
      window.removeEventListener("chatdoc", apply);
      window.removeEventListener("scroll", apply);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("touchstart", onTouchStart);
      document.removeEventListener("touchmove", onTouchMove);
    };
    // pathname в зависимостях: после ухода из кабинета снимаем data-cabinet, и лендинг снова прокручивается.
  }, [pathname]);
}
