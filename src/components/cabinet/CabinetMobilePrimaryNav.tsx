import { Clapperboard, Images } from "lucide-react";
import { OkiFace } from "./OkiFace";
import type { MobilePrimaryScreen } from "./mobile-primary-destination";
import { useT } from "@/lib/cabinet-i18n";
import { cn } from "@/lib/utils";

export type { MobilePrimaryScreen } from "./mobile-primary-destination";

export function CabinetMobilePrimaryNav({
  current,
  onOpen,
}: {
  current: MobilePrimaryScreen | null;
  onOpen: (screen: MobilePrimaryScreen) => void;
}) {
  const t = useT();
  const items = [
    { id: "content", label: t.nav.library, Icon: Images },
    { id: "oki", label: "OKI", Icon: null },
    { id: "production", label: t.myContent.production, Icon: Clapperboard },
  ] as const;
  return (
    <nav
      aria-label={t.nav.primaryNavigation}
      data-testid="cabinet-mobile-primary-nav"
      className="relative z-30 grid shrink-0 grid-cols-3 gap-1 border-t border-[var(--side-border)] bg-[var(--side-bg)] px-2 pt-1 text-[var(--side-text)] lg:hidden"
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
  );
}
