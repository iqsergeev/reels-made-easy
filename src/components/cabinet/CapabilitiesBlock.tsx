import { useState } from "react";
import {
  CalendarDays,
  Clapperboard,
  Film,
  GalleryHorizontal,
  Image as ImageIcon,
  Lightbulb,
  MessageCircle,
  Mic,
  TrendingUp,
  UserRound,
  Brain,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  CAPABILITIES,
  CAPABILITIES_TEXT,
  CAPABILITY_TABS,
  capabilitiesForTab,
  type Capability,
  type CapabilityIcon,
  type CapabilityRoute,
  type CapabilityTab,
} from "@/lib/capabilities";

const ICONS: Record<CapabilityIcon, LucideIcon> = {
  clapperboard: Clapperboard,
  image: ImageIcon,
  gallery: GalleryHorizontal,
  film: Film,
  avatar: UserRound,
  mic: Mic,
  hooks: Lightbulb,
  memory: Brain,
  calendar: CalendarDays,
  oki: MessageCircle,
  trend: TrendingUp,
};

/**
 * «Возможности xReels» под стартовым экраном чата: вкладки-фильтр и сетка карточек.
 * Блок лежит в той же прокрутке, что и чат: при прокрутке вниз чат уходит вверх. Клик только открывает раздел.
 */
export function CapabilitiesBlock({ onOpen }: { onOpen: (route: CapabilityRoute) => void }) {
  const T = CAPABILITIES_TEXT;
  const [tab, setTab] = useState<CapabilityTab>("all");
  const items = capabilitiesForTab(tab, CAPABILITIES);
  return (
    <section
      data-testid="capabilities"
      aria-labelledby="capabilities-title"
      className="mx-auto w-full min-w-0 max-w-[1040px] px-4 pb-10 pt-6 sm:pt-10 lg:pt-3 max-lg:pt-2 max-lg:[@media(max-height:740px)]:pt-0"
    >
      <h2 id="capabilities-title" className="font-display text-[26px] font-bold leading-tight tracking-tight sm:text-[32px]">
        {T.title}
      </h2>
      <p className="mt-1.5 text-[14px] leading-snug text-muted-foreground sm:text-[15px]">{T.subtitle}</p>
      <div
        role="tablist"
        aria-label={T.tabsLabel}
        data-testid="capabilities-tabs"
        className="-mx-4 mt-4 flex min-w-0 gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {CAPABILITY_TABS.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            data-testid={"capabilities-tab-" + id}
            onClick={() => setTab(id)}
            className={cn(
              "inline-flex min-h-10 shrink-0 cursor-pointer items-center rounded-full px-4 text-[14px] font-medium transition-colors",
              tab === id
                ? "bg-foreground text-background"
                : "border border-[var(--chat-capsule-border)] text-muted-foreground hover:bg-[var(--chat-btn)] hover:text-foreground",
            )}
          >
            {T.tabs[id]}
          </button>
        ))}
      </div>
      <ul
        data-testid="capabilities-grid"
        className="mt-4 grid min-w-0 grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4"
      >
        {items.map((c) => (
          <li key={c.id} className="min-w-0">
            <CapabilityCard item={c} onOpen={onOpen} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function CapabilityCard({ item, onOpen }: { item: Capability; onOpen: (route: CapabilityRoute) => void }) {
  const Icon = ICONS[item.icon];
  const soon = item.route.type === "soon";
  return (
    <button
      type="button"
      data-testid={"capability-" + item.id}
      aria-disabled={soon || undefined}
      onClick={() => {
        if (!soon) onOpen(item.route);
      }}
      className={cn(
        "relative flex h-full min-h-[132px] w-full min-w-0 flex-col items-start gap-2 rounded-2xl border border-[var(--chat-capsule-border)] bg-[var(--chat-capsule)] p-3.5 text-left transition-colors sm:p-4",
        soon ? "cursor-default opacity-70" : "cursor-pointer hover:bg-[var(--chat-btn)]",
      )}
    >
      <span className="flex w-full min-w-0 items-start justify-between gap-2">
        <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-background/60 text-foreground">
          <Icon className="size-5" strokeWidth={1.6} aria-hidden="true" />
        </span>
        {item.badge && (
          <span
            data-testid={"capability-badge-" + item.badge}
            className={cn(
              "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold leading-tight",
              item.badge === "new" ? "bg-foreground text-background" : "border border-[var(--chat-capsule-border)] text-muted-foreground",
            )}
          >
            {CAPABILITIES_TEXT.badges[item.badge]}
          </span>
        )}
      </span>
      <span className="min-w-0 break-words text-[15px] font-semibold leading-snug text-foreground">{item.title}</span>
      <span className="min-w-0 break-words text-[13px] leading-snug text-muted-foreground">{item.description}</span>
    </button>
  );
}
