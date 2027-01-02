import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { hasAnyUnreadReady, useOkiChatActivity } from "@/lib/oki-chat-activity";
import { HelpCircle, LoaderCircle, Lock, Menu, PanelLeftClose, PanelLeftOpen, Plus, X, type LucideIcon } from "lucide-react";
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
  /** Синяя точка-индикатор нового готового контента у пункта меню. */
  dot?: boolean | undefined;
  /** Подпись для скринридера у синей точки. */
  dotLabel?: string | undefined;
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
 * Браузер сам прокручивает прокручиваемый блок, чтобы показать элемент, получивший фокус.
 * Когда список разделов не помещается по высоте, клик по нижнему пункту («Модули», «Подключить MCP»)
 * прокручивал список меню вниз, а клик по верхнему («Чат») - обратно: меню «прыгало» туда-сюда.
 * Запоминаем прокрутку списка в момент нажатия и возвращаем её, если фокус после нажатия её сдвинул.
 * Прокрутку пальцем, колесом и фокус с клавиатуры (Tab) не трогаем.
 */
export function attachKeepScrollOnPointerFocus(el: HTMLElement): () => void {
  let saved: number | null = null;
  const onPointerDown = () => {
    saved = el.scrollTop;
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Tab") saved = null;
  };
  const restore = () => {
    if (saved == null) return;
    if (el.scrollTop !== saved) el.scrollTop = saved;
  };
  const onFocusIn = () => {
    if (saved == null) return;
    restore();
    requestAnimationFrame(() => {
      restore();
      requestAnimationFrame(() => {
        restore();
        saved = null;
      });
    });
  };
  el.addEventListener("pointerdown", onPointerDown, true);
  el.addEventListener("keydown", onKeyDown, true);
  el.addEventListener("focusin", onFocusIn, true);
  return () => {
    el.removeEventListener("pointerdown", onPointerDown, true);
    el.removeEventListener("keydown", onKeyDown, true);
    el.removeEventListener("focusin", onFocusIn, true);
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
        "relative flex h-10 cursor-pointer items-center gap-3 rounded-xl text-left text-[14px] font-normal transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        collapsed ? "w-10 justify-center" : cn("w-full px-3", withAccessory && "pr-11"),
        it.active ? "bg-[var(--side-active)] text-[var(--side-text)]" : "text-[var(--side-text)] hover:bg-[var(--side-active)]/60",
        it.locked && "opacity-60",
      )}
    >
      <span className="relative inline-flex size-[18px] shrink-0 items-center justify-center">
        <it.icon className="size-[18px]" strokeWidth={1.5} aria-hidden="true" />
        {/* Маленькая зелёная точка «на связи» у чата с OKI. */}
        {it.id === "chat" ? (
          <span
            data-testid="nav-online-dot"
            aria-hidden="true"
            className="absolute -right-0.5 -top-0.5 size-2 rounded-full bg-[#22c55e] ring-2 ring-[var(--side-bg)]"
          />
        ) : null}
      </span>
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
      {!it.locked && !it.busy && it.dot ? (
        <span
          role="status"
          aria-label={it.dotLabel ?? t.myContent.newContentAvailable}
          data-testid={`nav-new-dot-${it.id}`}
          className={cn(
            "pointer-events-none h-2 w-2 shrink-0 rounded-full bg-[#3B82F6]",
            collapsed ? "absolute -right-0.5 -top-0.5 ring-2 ring-[var(--side-bg)]" : "ml-auto",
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
              className="pointer-events-none select-none px-3 pb-1 pt-3 text-[13px] font-normal text-[var(--side-muted)]"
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
  headerAccount,
  headerRight,
  okiChatHeader,
  onBrand,
  onNewChat,
  onStartGuide,
  showStartGuide = false,
  startGuideActive = false,
  chatList,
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
  /** Статус подписки в телефонной шапке (справа). Круглого аватара там нет. */
  headerAccount?: ReactNode;
  /** Баланс и кнопка подписки справа в телефонной шапке. */
  headerRight?: ReactNode;
  /** Чат OKI на телефоне: по центру знак и имя, под ними статус подписки. Без логотипа xReels и без круглой кнопки справа. */
  okiChatHeader?: { subscriptionLabel: string } | undefined;
  /** «Новый чат»: открывает пустой стартовый экран OKI. Нет - кнопки нет. */
  onNewChat?: (() => void) | undefined;
  /** Кнопка «?» («С чего начать») рядом с «Новый чат». Пропадает, когда все 6 шагов гайда выполнены. */
  onStartGuide?: (() => void) | undefined;
  showStartGuide?: boolean | undefined;
  startGuideActive?: boolean | undefined;
  /** Раскрывающийся список диалогов OKI под разделами. Функция получает «после выбора». */
  chatList?: ((after?: () => void) => ReactNode) | undefined;
}) {
  const t = useT();
  const okiActivity = useOkiChatActivity();
  const menuReadyDot = hasAnyUnreadReady(okiActivity) || items.some((it) => !it.locked && !it.busy && Boolean(it.dot));
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const deskNavScrollRef = useKeepScrollOnPointerFocus<HTMLDivElement>();
  const drawerNavScrollRef = useKeepScrollOnPointerFocus<HTMLDivElement>();
  const openRef = useRef<HTMLButtonElement>(null);

  useEffect(() => setCollapsed(readSidebarCollapsed()), []);
  // Отдельная строка над прокруткой: «Твои чаты» может прокрутить к первому диалогу, не закрывая его кнопкой.
  const newChatButton = (compact: boolean, after?: () => void) =>
    onNewChat ? (
      <div data-testid="sidebar-new-chat-row" className={cn("mb-3 flex shrink-0 items-center gap-2", compact ? "flex-col" : "w-full")}>
        <button
          type="button"
          data-testid="sidebar-new-chat"
          onClick={() => {
            onNewChat();
            after?.();
          }}
          title={compact ? t.assistantChat.newChat : undefined}
          className={cn(
            "flex h-10 shrink-0 cursor-pointer items-center gap-3 rounded-2xl border border-[var(--side-pill-border)] bg-[var(--side-bg)] text-left text-[14px] text-[var(--side-text)] transition-colors hover:bg-[var(--side-active)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            compact ? "w-10 justify-center" : "min-w-0 flex-1 px-3",
          )}
        >
          <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-[var(--side-accent)] text-white">
            <Plus className="size-4" strokeWidth={2.25} aria-hidden="true" />
          </span>
          <span className={compact ? "sr-only" : "min-w-0 truncate"}>{t.assistantChat.newChat}</span>
        </button>
        {showStartGuide && onStartGuide ? (
          <button
            type="button"
            data-testid="sidebar-start-guide"
            aria-label={t.assistantChat.startGuide}
            title={t.assistantChat.startGuide}
            aria-pressed={startGuideActive}
            onClick={() => {
              onStartGuide();
              after?.();
            }}
            className={cn(
              "inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full border p-0 leading-none text-[var(--side-text)] transition-colors hover:bg-[var(--side-active)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              startGuideActive
                ? "border-foreground/50 bg-[var(--side-active)]"
                : "border-[var(--side-pill-border)] bg-[var(--side-bg)]",
            )}
          >
            <HelpCircle className="block size-[18px] shrink-0" strokeWidth={2} aria-hidden="true" />
          </button>
        ) : null}
      </div>
    ) : null;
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
        className="inline-flex cursor-pointer items-center rounded-full px-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
          "z-40 hidden h-full min-h-0 shrink-0 flex-col border-r border-[var(--side-border)] bg-[var(--side-bg)] py-3 transition-[width] duration-200 lg:flex",
          collapsed ? "w-[64px] min-w-[64px] max-w-[64px] items-center px-3" : "w-[264px] min-w-[264px] max-w-[264px] px-3",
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
        {newChatButton(collapsed)}
        <div
          ref={deskNavScrollRef}
          data-nav-scroll="sidebar"
          className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain [overflow-anchor:none] [scrollbar-gutter:stable]"
        >
          <NavList items={items} collapsed={collapsed} />
          {!collapsed && chatList?.()}
        </div>
        <div className={cn("mt-3 flex flex-col gap-3 border-t border-border pt-3", collapsed && "items-center")}>
          {collapsed ? collapsedFooter : footer}
          {typeof account === "function" ? account(collapsed) : account}
        </div>
      </aside>

      {/* Телефон: тонкая шапка с кнопкой меню, разделы - в шторке.
          min-h-14: padding-top safe-area добавляется сверху, кнопка меню остаётся целиком. */}
      <div
        data-testid="cabinet-mobile-header"
        data-oki-chat={okiChatHeader ? "true" : undefined}
        className={cn(
          "z-40 flex items-center gap-2 bg-transparent px-3 lg:hidden",
          okiChatHeader
            ? "pointer-events-none absolute left-0 top-0 border-b-0 pt-[calc(env(safe-area-inset-top)+0.5rem)]"
            : // Остальные разделы на телефоне: кнопки ≡ и «Автопилот» плавают поверх ленты без полосы-подложки,
              // контент при прокрутке уходит под них, а не обрезается нижней границей шапки.
              "pointer-events-none absolute inset-x-0 top-0 min-h-14 border-b-0 pt-[env(safe-area-inset-top)]",
        )}
      >
        <button
          ref={openRef}
          type="button"
          onClick={() => setDrawer(true)}
          aria-label={t.nav.openMenu}
          aria-expanded={drawer}
          data-testid="drawer-open"
          className="cabinet-glass cabinet-glass-circle pointer-events-auto relative z-10 inline-flex size-10 cursor-pointer items-center justify-center text-foreground transition-colors hover:bg-[var(--glass-fill-strong)]"
        >
          <Menu className="size-5" aria-hidden="true" />
          {items.some((it) => it.busy) ? (
            <LoaderCircle
              data-testid="drawer-busy"
              aria-hidden="true"
              className="pointer-events-none absolute right-0.5 top-0.5 size-3.5 animate-spin text-muted-foreground"
            />
          ) : menuReadyDot ? (
            <span
              data-testid="drawer-ready-dot"
              aria-hidden="true"
              className="pointer-events-none absolute right-0 top-0 h-2.5 w-2.5 rounded-full bg-blue-500 ring-2 ring-background"
            />
          ) : null}
        </button>
        {headerRight ? <div className="pointer-events-auto ml-auto flex min-w-0 shrink items-center justify-end" data-testid="header-right">{headerRight}</div> : null}
        {okiChatHeader ? null : (
          <>
            {headerAccount ? <div className="pointer-events-auto ml-auto flex shrink-0 items-center" data-testid="header-account">{headerAccount}</div> : null}
          </>
        )}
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
            className="absolute inset-y-0 left-0 flex w-[min(86vw,320px)] flex-col overflow-hidden border-r border-[var(--side-border)] bg-[var(--side-bg)] px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-[env(safe-area-inset-top)] shadow-2xl outline-none animate-in slide-in-from-left duration-200"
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
            {newChatButton(false, () => setDrawer(false))}
            <div
              ref={drawerNavScrollRef}
              data-nav-scroll="drawer"
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain [overflow-anchor:none]"
            >
              <NavList items={items.filter((it) => !it.mobileHidden)} collapsed={false} onPicked={() => setDrawer(false)} />
              {chatList?.(() => setDrawer(false))}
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
