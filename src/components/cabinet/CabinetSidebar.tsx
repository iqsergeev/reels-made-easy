import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { LoaderCircle, Lock, Menu, PanelLeftClose, PanelLeftOpen, X, type LucideIcon } from "lucide-react";
import { Wordmark } from "@/components/Wordmark";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import { isChatDoc } from "@/lib/visual-viewport";
import { sheetCloseFocusClass } from "@/components/cabinet/sheet-close";

/**
 * Куда вернуть прокрутку окна, пока открыта телефонная шторка.
 * В «Чате» страница длинная - оставляем место, где человек был.
 * На остальных экранах оболочка должна стоять в нуле, иначе iOS уводит её вверх.
 */
export function drawerScrollTarget(
  chatDoc: boolean,
  savedX: number,
  savedY: number,
): { x: number; y: number } {
  return chatDoc ? { x: savedX, y: savedY } : { x: 0, y: 0 };
}

export type SidebarItem = {
  id: string;
  label: string;
  icon: LucideIcon;
  active: boolean;
  onSelect: () => void;
  /** Маленький счётчик (например, ролики в работе). */
  badge?: number | undefined;
  /** Идёт загрузка или сборка: маленький спиннер у пункта (без смещения вёрстки). */
  busy?: boolean | undefined;
  /** Скрыть пункт в телефонной шторке (на компьютере он остаётся). */
  mobileHidden?: boolean | undefined;
  /** Некликабельный заголовок группы: одинаковая подпись у пунктов одной группы. */
  group?: string | undefined;
  /** Короткая метка рядом с пунктом (у «Чата» - «главное»). */
  mark?: string | undefined;
  /** Своя кнопка справа в строке пункта (у «Чата» - статус Telegram). В свёрнутой панели не видна. */
  accessory?: ReactNode;
  /** Закрыт до конца экспресс-распаковки: замок вместо счётчика, клик ведёт в чат. */
  locked?: boolean | undefined;
  /** Подсказка к замку (title и aria). */
  lockedHint?: string | undefined;
};

/**
 * Список разделов в меню не должен сдвигаться от перехода в другой раздел.
 * Сдвигают его две вещи:
 * 1) браузер прокручивает прокручиваемый блок, чтобы показать пункт, получивший фокус после клика;
 * 2) восстановление прокрутки роутера (scrollRestoration): при смене ?section= он возвращает
 *    каждому прокручиваемому блоку, включая список меню, ту прокрутку, что была у этого адреса раньше.
 *    Из-за этого список прыгал к старому положению и тут же возвращался обратно (или наоборот).
 * Поэтому после нажатия мышью или пальцем по списку держим его прокрутку такой, какой она была
 * в момент нажатия: возвращаем её сразу в обработчике scroll (до отрисовки кадра) и ещё несколько
 * кадров подряд. Прокрутку колесом, пальцем, полосой прокрутки и фокус с клавиатуры (Tab) не трогаем.
 */
export const KEEP_SCROLL_HOLD_MS = 600;

export function attachKeepScrollOnPointerFocus(el: HTMLElement): () => void {
  let saved: number | null = null;
  let until = 0;
  let frame = 0;
  const active = () => saved != null && performance.now() <= until;
  const restore = () => {
    if (!active()) {
      saved = null;
      return;
    }
    if (el.scrollTop !== saved) el.scrollTop = saved as number;
  };
  const tick = () => {
    restore();
    if (saved != null) frame = requestAnimationFrame(tick);
  };
  const release = () => {
    saved = null;
    cancelAnimationFrame(frame);
  };
  const onPointerDown = (e: PointerEvent) => {
    // Нажатие на саму полосу прокрутки списка - пользователь листает список, не держим.
    const r = el.getBoundingClientRect();
    const onScrollbar =
      e.target === el && (e.clientX - r.left >= el.clientWidth || e.clientY - r.top >= el.clientHeight);
    if (onScrollbar) {
      release();
      return;
    }
    saved = el.scrollTop;
    until = performance.now() + KEEP_SCROLL_HOLD_MS;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(tick);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Tab" || e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "PageDown" || e.key === "PageUp" || e.key === "Home" || e.key === "End") release();
  };
  el.addEventListener("pointerdown", onPointerDown, true);
  el.addEventListener("keydown", onKeyDown, true);
  el.addEventListener("scroll", restore);
  el.addEventListener("wheel", release, { passive: true });
  el.addEventListener("touchmove", release, { passive: true });
  return () => {
    release();
    el.removeEventListener("pointerdown", onPointerDown, true);
    el.removeEventListener("keydown", onKeyDown, true);
    el.removeEventListener("scroll", restore);
    el.removeEventListener("wheel", release);
    el.removeEventListener("touchmove", release);
  };
}

/** Callback-ref: список разделов в боковой панели есть всегда, в телефонной шторке - только пока она открыта. */
export function useKeepScrollOnPointerFocus<T extends HTMLElement>() {
  const detach = useRef<(() => void) | null>(null);
  return useCallback((el: T | null) => {
    detach.current?.();
    detach.current = el ? attachKeepScrollOnPointerFocus(el) : null;
  }, []);
}


type NavGroup = { key: string; label?: string; items: SidebarItem[] };

/** Собирает подряд идущие пункты с одной подписью группы. Без group - отдельный блок сверху. */
export function groupSidebarItems(items: SidebarItem[]): NavGroup[] {
  const groups: NavGroup[] = [];
  for (const item of items) {
    const label = item.group;
    const last = groups.at(-1);
    if (last && last.label === label) last.items.push(item);
    else groups.push({ key: label ?? item.id, ...(label ? { label } : {}), items: [item] });
  }
  return groups;
}

/** Ключ состояния «свёрнута / развёрнута» в localStorage - одно на все экраны кабинета. */
export const SIDEBAR_KEY = "reels-sidebar";

export function readSidebarCollapsed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(SIDEBAR_KEY) === "collapsed";
  } catch {
    return false;
  }
}

function NavItem({
  it,
  collapsed,
  onPicked,
}: {
  it: SidebarItem;
  collapsed: boolean;
  onPicked?: (() => void) | undefined;
}) {
  const t = useT();
  const busyLabel = t.nav.workshopBusy;
  const withAccessory = Boolean(it.accessory) && !collapsed;
  const button = (
    <button
      type="button"
      data-nav={it.id}
      aria-current={it.active ? "page" : undefined}
      title={it.locked ? it.lockedHint : collapsed ? (it.mark ? `${it.label}, ${it.mark}` : it.label) : undefined}
      aria-label={
        it.locked
          ? `${it.label}. ${it.lockedHint ?? ""}`.trim()
          : it.mark
            ? `${it.label}, ${it.mark}`
            : collapsed
              ? it.label
              : undefined
      }
      data-locked={it.locked ? "true" : undefined}
      onClick={() => {
        it.onSelect();
        onPicked?.();
      }}
      className={cn(
        "relative flex h-10 cursor-pointer items-center gap-3 rounded-xl text-left text-[14px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        collapsed ? "w-10 justify-center" : cn("w-full px-3", withAccessory && "pr-11"),
        it.active ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
        it.locked && "opacity-60",
      )}
    >
      <it.icon className="size-[18px] shrink-0" aria-hidden="true" />
      {!collapsed && <span className="min-w-0 truncate">{it.label}</span>}
      {it.locked ? (
        <Lock
          data-testid={`nav-lock-${it.id}`}
          className={cn("size-3.5 shrink-0", collapsed ? "absolute -right-0.5 -top-0.5" : "ml-auto")}
          aria-hidden="true"
        />
      ) : null}
      {!it.locked && it.mark && !it.badge ? (
        <span
          data-nav-mark={it.id}
          className={cn(
            "shrink-0 rounded-md border border-border bg-background font-semibold text-muted-foreground",
            collapsed
              ? "absolute -right-1 -top-0.5 px-0.5 py-px text-[8px] leading-3"
              : "ml-auto px-1.5 py-0.5 text-[10px] leading-4",
          )}
        >
          {it.mark}
        </span>
      ) : null}
      {!it.locked && it.busy ? (
        // Поверх строки, не в потоке: появление и исчезновение спиннера не двигает подпись и счётчик.
        <LoaderCircle
          role="status"
          aria-label={busyLabel}
          data-testid={`nav-busy-${it.id}`}
          className={cn(
            "pointer-events-none absolute animate-spin text-muted-foreground",
            collapsed ? "-right-1 -top-1 size-3.5" : cn("top-1/2 -mt-2 size-4", it.badge ? "right-9" : "right-3"),
          )}
        />
      ) : null}
      {!it.locked && it.badge ? (
        <span
          className={cn(
            "rounded-full bg-foreground px-1.5 text-[10px] font-bold leading-4 text-background",
            collapsed ? "absolute -right-0.5 -top-0.5" : "ml-auto",
          )}
        >
          {it.badge}
        </span>
      ) : null}
    </button>
  );
  if (!withAccessory) return button;
  // Кнопка в кнопке недопустима - значок лежит поверх строки справа, отдельной кнопкой.
  return (
    <div className="relative" data-nav-row={it.id}>
      {button}
      <div className="absolute right-1 top-1/2 -translate-y-1/2">{it.accessory}</div>
    </div>
  );
}

function NavList({ items, collapsed, onPicked }: { items: SidebarItem[]; collapsed: boolean; onPicked?: () => void }) {
  const t = useT();
  const groups = groupSidebarItems(items);
  return (
    <nav aria-label={t.nav.sections} className="flex flex-col">
      {groups.map((group, index) => (
        <div
          key={group.key}
          role={group.label ? "group" : undefined}
          aria-label={group.label}
          data-nav-group={group.label ? group.key : undefined}
          className={cn("flex flex-col gap-0.5", index > 0 && "mt-1.5")}
        >
          {group.label && !collapsed ? (
            <div
              data-nav-heading
              className="pointer-events-none select-none px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground"
            >
              {group.label}
            </div>
          ) : null}
          {group.label && collapsed && index > 0 ? (
            <div className="mx-auto my-1.5 h-px w-6 bg-border" aria-hidden="true" data-nav-divider />
          ) : null}
          {group.items.map((it) => (
            <NavItem key={it.id} it={it} collapsed={collapsed} onPicked={onPicked} />
          ))}
        </div>
      ))}
    </nav>
  );
}

/**
 * Общая навигация кабинета, как у чатов с ИИ: слева панель разделов. На компьютере
 * она сворачивается в узкую полосу иконок (состояние помнит localStorage), на телефоне -
 * шторка по кнопке в левом верхнем углу. Автопилот, направление, аккаунт и
 * тестовые кнопки владельца живут внизу панели, а не в шапке.
 * Окна подтверждения рисуются выше (z-[100]): панель - z-40, шторка - z-[90].
 */
export function CabinetSidebar({
  items,
  footer,
  collapsedFooter,
  account,
  drawerBar,
  onBrand,
}: {
  items: SidebarItem[];
  /** Логотип «xReels.» - кнопка: открывает чат. Без обработчика - просто надпись. */
  onBrand?: (() => void) | undefined;
  /** Развёрнутая панель: автопилот, направление, тестовые кнопки. Тема - только в «Настройках». */
  footer?: ReactNode;
  /** Свёрнутая полоса: только самое нужное иконками. */
  collapsedFooter?: ReactNode;
  /** Блок профиля с меню аккаунта. Функция получает «панель свёрнута». */
  account?: ReactNode | ((collapsed: boolean) => ReactNode);
  drawerBar?: ReactNode;
}) {
  const t = useT();
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const deskNavScrollRef = useKeepScrollOnPointerFocus<HTMLDivElement>();
  const drawerNavScrollRef = useKeepScrollOnPointerFocus<HTMLDivElement>();
  const openRef = useRef<HTMLButtonElement>(null);

  useEffect(() => setCollapsed(readSidebarCollapsed()), []);
  const brand = (where: string, after?: () => void) =>
    onBrand ? (
      <button
        type="button"
        onClick={() => {
          onBrand();
          after?.();
        }}
        aria-label={t.nav.openChat}
        title={t.nav.openChat}
        data-testid={`brand-${where}`}
        className="-mx-1 inline-flex cursor-pointer items-center rounded-lg px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Wordmark className="text-[17px]" />
      </button>
    ) : (
      <Wordmark className="text-[17px]" />
    );
  const toggle = () => {
    setCollapsed((c) => {
      const next = !c;
      try {
        if (next) window.localStorage.setItem(SIDEBAR_KEY, "collapsed");
        else window.localStorage.removeItem(SIDEBAR_KEY);
      } catch {
        // приватный режим - состояние не переживёт перезагрузку
      }
      return next;
    });
  };

  // Шторка на телефоне: Esc закрывает. Фокус - на саму шторку, не на крестик:
  // иначе Safari в тёмной теме рисует синюю круглую обводку. При закрытии фокус
  // возвращается на кнопку меню. Прокрутку окна прижимаем: iOS часто игнорирует
  // preventScroll и уводит visualViewport, из-за этого в кадре остаётся только низ меню.
  useEffect(() => {
    if (!drawer) return;
    dialogRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawer(false);
    };
    window.addEventListener("keydown", onKey);
    const chatDoc = isChatDoc();
    const savedX = window.scrollX;
    const savedY = window.scrollY;
    const pin = () => {
      const { x, y } = drawerScrollTarget(chatDoc, savedX, savedY);
      if (window.scrollX !== x || window.scrollY !== y) window.scrollTo(x, y);
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    pin();
    window.addEventListener("scroll", pin);
    const later = [50, 200].map((ms) => window.setTimeout(pin, ms));
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", pin);
      later.forEach((id) => window.clearTimeout(id));
      document.body.style.overflow = prev;
      pin();
      openRef.current?.focus({ preventScroll: true });
    };
  }, [drawer]);

  return (
    <>
      {/* Компьютер: панель во всю высоту оболочки кабинета. */}
      {/* Высота - как у оболочки кабинета (flex h-[var(--vvh)]), без sticky и 100dvh:
          иначе на iOS панель съезжает, когда после «Чата» меняется визуальная высота окна. */}
      <aside
        data-testid="cabinet-sidebar"
        data-collapsed={collapsed ? "true" : "false"}
        className={cn(
          "z-40 hidden h-full min-h-0 shrink-0 flex-col border-r border-border bg-background py-3 transition-[width] duration-200 lg:flex",
          collapsed ? "w-[64px] items-center px-3" : "w-[264px] px-3",
        )}
      >
        <div className={cn("mb-4 flex items-center", collapsed ? "justify-center" : "justify-between pl-2")}>
          {!collapsed && brand("sidebar")}
          <button
            type="button"
            onClick={toggle}
            aria-label={collapsed ? t.nav.expand : t.nav.collapse}
            title={collapsed ? t.nav.expand : t.nav.collapse}
            aria-expanded={!collapsed}
            data-testid="sidebar-toggle"
            className="inline-flex size-10 cursor-pointer items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            {collapsed ? <PanelLeftOpen className="size-[18px]" aria-hidden="true" /> : <PanelLeftClose className="size-[18px]" aria-hidden="true" />}
          </button>
        </div>
        <div
          ref={deskNavScrollRef}
          data-nav-scroll="sidebar"
          className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain [overflow-anchor:none]"
        >
          <NavList items={items} collapsed={collapsed} />
        </div>
        <div className={cn("mt-3 flex flex-col gap-3 border-t border-border pt-3", collapsed && "items-center")}>
          {collapsed ? collapsedFooter : footer}
          {typeof account === "function" ? account(collapsed) : account}
        </div>
      </aside>

      {/* Телефон: тонкая шапка с кнопкой меню, разделы - в шторке. */}
      <div className="sticky top-0 z-40 flex h-14 shrink-0 items-center gap-2 border-b border-border bg-background/90 px-2 pt-[env(safe-area-inset-top)] backdrop-blur lg:hidden">
        <button
          ref={openRef}
          type="button"
          onClick={() => setDrawer(true)}
          aria-label={t.nav.openMenu}
          aria-expanded={drawer}
          data-testid="drawer-open"
          className="relative inline-flex size-10 cursor-pointer items-center justify-center rounded-xl text-foreground transition-colors hover:bg-muted"
        >
          <Menu className="size-5" aria-hidden="true" />
          {items.some((it) => it.busy) ? (
            <LoaderCircle
              data-testid="drawer-busy"
              aria-hidden="true"
              className="pointer-events-none absolute right-0.5 top-0.5 size-3.5 animate-spin text-muted-foreground"
            />
          ) : null}
        </button>
        {brand("header")}
      </div>
      {drawer && (
        <div
          className="fixed left-0 top-0 z-[90] h-[100svh] w-full lg:hidden"
          data-testid="cabinet-drawer"
        >
          {/* fixed + 100svh, не absolute inset-0: шторка всегда в видимом окне.
              absolute привязан к оболочке, и если оболочка длиннее экрана (чат на телефоне)
              или iOS сдвинул visualViewport, в кадре остаётся только низ меню, а под ним
              чёрная пустота. 100svh не растёт, когда прячется адресная строка, поэтому
              шторка не прыгает, как это было в 1.202, когда высота бралась от динамического окна. */}
          <button
            type="button"
            aria-label={t.nav.closeMenu}
            tabIndex={-1}
            className="absolute inset-0 cursor-default bg-black/50"
            onClick={() => setDrawer(false)}
          />
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={t.nav.sections}
            tabIndex={-1}
            className="absolute inset-y-0 left-0 flex w-[min(86vw,320px)] flex-col overflow-hidden border-r border-border bg-background px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-[env(safe-area-inset-top)] shadow-2xl outline-none animate-in slide-in-from-left duration-200"
          >
            {/* Верх шторки повторяет телефонную шапку: строка h-14 с границей снизу и отступ слева
                как у логотипа в шапке (кнопка меню 40 + зазор 8 - поля кнопки логотипа).
                Иначе при открытии шторки логотип «xReels.» прыгал влево на 36 px и вниз на 4,5 px. */}
            <div className="-mx-3 mb-4 flex h-14 shrink-0 items-center justify-between border-b border-border pl-[56px] pr-2">
              {brand("drawer", () => setDrawer(false))}
              <button
                type="button"
                data-testid="drawer-close"
                onClick={() => setDrawer(false)}
                aria-label={t.nav.closeMenu}
                className={cn(
                  "inline-flex size-10 cursor-pointer items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
                  sheetCloseFocusClass,
                )}
              >
                <X className="size-5" aria-hidden="true" />
              </button>
            </div>
            <div
              ref={drawerNavScrollRef}
              data-nav-scroll="drawer"
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain [overflow-anchor:none]"
            >
              <NavList items={items.filter((it) => !it.mobileHidden)} collapsed={false} onPicked={() => setDrawer(false)} />
            </div>
            <div className="mt-3 flex flex-col gap-3 border-t border-border pt-3">
              <div
                className="flex flex-col gap-3"
                onClick={(e) => {
                  if ((e.target as HTMLElement).closest("button, a")) setDrawer(false);
                }}
              >
                {footer}
              </div>
              {/* Аватар с меню аккаунта - в самом низу шторки, как на компьютере. Меню рисуется
                  поверх шторки (z-[110]); выбор пункта меню закрывает шторку. */}
              {drawerBar ? (
                <div
                  data-testid="drawer-bottom-bar"
                  className="relative"
                  onClick={(e) => {
                    if ((e.target as HTMLElement).closest("button")) setDrawer(false);
                  }}
                >
                  {drawerBar}
                </div>
              ) : account ? (
                <div
                  data-testid="drawer-account"
                  onClick={(e) => {
                    if ((e.target as HTMLElement).closest?.("[role=menuitem]:not([aria-haspopup])")) setDrawer(false);
                  }}
                >
                  {typeof account === "function" ? account(false) : account}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
