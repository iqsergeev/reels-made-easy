import { Clapperboard, Images } from "lucide-react";
import { OkiFace } from "./OkiFace";
import type { MobilePrimaryScreen } from "./mobile-primary-destination";
import { useT } from "@/lib/cabinet-i18n";
import { cn } from "@/lib/utils";

export type { MobilePrimaryScreen } from "./mobile-primary-destination";

export const MOBILE_PRODUCTION_ACTION_DOCK_ID = "mobile-production-action-dock";

export function CabinetMobilePrimaryNav({
  current,
  onOpen,
}: {
  current: MobilePrimaryScreen | null;
  onOpen: (screen: MobilePrimaryScreen) => void;
}) {
  const t = useT();
  const items = [
    { id: "production", label: t.myContent.production, Icon: Clapperboard },
    { id: "content", label: t.myContent.readyTab, Icon: Images },
    { id: "oki", label: "OKI", Icon: null },
  ] as const;
  return (
    <>
    {/* Слоты не перекрывают ленту: док и меню занимают свои строки под прокруткой. */}
    <div id={MOBILE_PRODUCTION_ACTION_DOCK_ID} data-testid="mobile-production-action-dock"
      className="relative z-30 shrink-0 border-t border-border bg-background px-4 py-2 empty:hidden sm:px-6 lg:hidden" />
    <nav
      aria-label={t.nav.primaryNavigation}
      data-testid="cabinet-mobile-primary-nav"
      className="relative bottom-0 z-30 grid shrink-0 grid-cols-3 gap-1 border-t border-[var(--side-border)] bg-[var(--side-bg)] px-2 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] text-[var(--side-text)] lg:hidden"
    >
      {items.map(({ id, label, Icon }) => {
        const selected = id === current;
        return (
          <button
            key={id}
            type="button"
            aria-current={selected ? "page" : undefined}
            onClick={() => {
              if (!selected) onOpen(id);
            }}
            className="flex min-h-12 min-w-0 cursor-pointer items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span
              className={cn(
                "mx-0.5 flex h-11 min-w-0 max-w-full flex-col items-center justify-center gap-0.5 rounded-full px-3",
                selected ? "bg-[var(--side-active)]" : "",
              )}
            >
              {Icon ? (
                <Icon className="size-[19px] shrink-0" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <OkiFace
                  state="idle"
                  size={22}
                  cut={selected ? "var(--side-active)" : "var(--side-bg)"}
                />
              )}
              <span className="whitespace-nowrap text-[11px] leading-3 font-medium">{label}</span>
            </span>
          </button>
        );
      })}
    </nav>
    </>
  );
}
