import { useEffect, useRef, useState, type ReactNode } from "react";
import { Menu, PanelLeftClose, PanelLeftOpen, X, type LucideIcon } from "lucide-react";
import { Wordmark } from "@/components/Wordmark";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";

export type SidebarItem = {
  id: string;
  label: string;
  icon: LucideIcon;
  active: boolean;
  onSelect: () => void;
  /** Маленький счётчик (например, ролики в работе). */
  badge?: number | undefined;
  /** Скрыть пункт в телефонной шторке (на компьютере он остаётся). */
  mobileHidden?: boolean | undefined;
};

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

function NavList({ items, collapsed, onPicked }: { items: SidebarItem[]; collapsed: boolean; onPicked?: () => void }) {
  const t = useT();
  return (
    <nav aria-label={t.nav.sections} className="flex flex-col gap-0.5">
      {items.map((it) => (
        <button
          key={it.id}
          type="button"
          data-nav={it.id}
          aria-current={it.active ? "page" : undefined}
          title={collapsed ? it.label : undefined}
          aria-label={collapsed ? it.label : undefined}
          onClick={() => {
            it.onSelect();
            onPicked?.();
          }}
          className={cn(
            "relative flex h-10 cursor-pointer items-center gap-3 rounded-xl text-left text-[14px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            collapsed ? "w-10 justify-center" : "w-full px-3",
            it.active ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
          )}
        >
          <it.icon className="size-[18px] shrink-0" aria-hidden="true" />
          {!collapsed && <span className="min-w-0 truncate">{it.label}</span>}
          {it.badge ? (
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
  /** Логотип «Хитрые Reels.» - кнопка: открывает чат. Без обработчика - просто надпись. */
  onBrand?: (() => void) | undefined;
  /** Развёрнутая панель: автопилот, направление, тестовые кнопки. Тема - только в «Настройках». */
  footer?: ReactNode;
  /** Свёрнутая полоса: только самое нужное иконками. */
  collapsedFooter?: ReactNode;
  /** Аватар с меню аккаунта. */
  account?: ReactNode;
  drawerBar?: ReactNode;
}) {
  const t = useT();
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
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

  // Шторка на телефоне: Esc закрывает, фокус - на кнопку закрытия и обратно.
  useEffect(() => {
    if (!drawer) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawer(false);
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
      openRef.current?.focus();
    };
  }, [drawer]);

  return (
    <>
      {/* Компьютер: панель во всю высоту экрана, прилипает при прокрутке. */}
      <aside
        data-testid="cabinet-sidebar"
        data-collapsed={collapsed ? "true" : "false"}
        className={cn(
          "sticky top-0 z-40 hidden h-dvh shrink-0 flex-col border-r border-border bg-background py-3 transition-[width] duration-200 lg:flex",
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
        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
          <NavList items={items} collapsed={collapsed} />
        </div>
        <div className={cn("mt-3 flex flex-col gap-3 border-t border-border pt-3", collapsed && "items-center")}>
          {collapsed ? collapsedFooter : footer}
          {account}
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
          className="inline-flex size-10 cursor-pointer items-center justify-center rounded-xl text-foreground transition-colors hover:bg-muted"
        >
          <Menu className="size-5" aria-hidden="true" />
        </button>
        {brand("header")}
      </div>
      {drawer && (
        <div className="fixed inset-0 z-[90] lg:hidden" data-testid="cabinet-drawer">
          <button
            type="button"
            aria-label={t.nav.closeMenu}
            tabIndex={-1}
            className="absolute inset-0 cursor-default bg-black/50"
            onClick={() => setDrawer(false)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t.nav.sections}
            className="absolute inset-y-0 left-0 flex w-[min(86vw,320px)] flex-col border-r border-border bg-background px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-[calc(0.75rem+env(safe-area-inset-top))] shadow-2xl animate-in slide-in-from-left duration-200"
          >
            <div className="mb-4 flex items-center justify-between pl-2">
              {brand("drawer", () => setDrawer(false))}
              <button
                ref={closeRef}
                type="button"
                onClick={() => setDrawer(false)}
                aria-label={t.nav.closeMenu}
                className="inline-flex size-10 cursor-pointer items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <X className="size-5" aria-hidden="true" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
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
                    if ((e.target as HTMLElement).closest?.("[role=menuitem]")) setDrawer(false);
                  }}
                >
                  {account}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
