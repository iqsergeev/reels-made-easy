/** Слот главной кнопки мастера подложек на телефоне. Нижнего меню разделов больше нет. */
export const MOBILE_PRODUCTION_ACTION_DOCK_ID = "mobile-production-action-dock";

export function MobileProductionActionDock() {
  return (
    <div
      id={MOBILE_PRODUCTION_ACTION_DOCK_ID}
      data-testid="mobile-production-action-dock"
      className="relative z-30 shrink-0 border-t border-border bg-background px-4 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] empty:hidden sm:px-6 lg:hidden"
    />
  );
}
