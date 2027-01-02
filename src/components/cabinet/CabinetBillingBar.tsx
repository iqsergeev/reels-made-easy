import { useEffect, useState, useSyncExternalStore } from "react";
import { Coins } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLang } from "@/lib/i18n";
import { formatCredits } from "@/lib/credits";
import { getMyCredits } from "@/lib/credits.functions";
import {
  getOkiChatActivitySnapshot,
  subscribeOkiChatActivity,
  updateLiveCredits,
} from "@/lib/oki-chat-activity";

/** Живой баланс кредитов: берётся из общего хранилища, которое обновляется после каждого списания. */
export function useLiveCreditsBalance(): number | null {
  const activity = useSyncExternalStore(
    subscribeOkiChatActivity,
    getOkiChatActivitySnapshot,
    getOkiChatActivitySnapshot,
  );
  const [own, setOwn] = useState<number | null>(null);
  useEffect(() => {
    if (activity.liveCredits) return;
    let alive = true;
    getMyCredits()
      .then((res) => {
        if (!alive || !res.ok) return;
        setOwn(res.credits.balance);
        updateLiveCredits(res.credits);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return activity.liveCredits ? activity.liveCredits.balance : own;
}

export function subscriptionButtonLabel(subscribed: boolean, en: boolean): string {
  if (subscribed) return en ? "My subscription" : "Моя подписка";
  return en ? "Choose a subscription" : "Выбрать подписку";
}

/** Верхняя панель кабинета: баланс в кредитах и кнопка подписки. Видна в любом разделе. */
export function CabinetBillingBar({
  subscribed,
  onOpen,
  variant,
  className,
}: {
  subscribed: boolean;
  onOpen: () => void;
  /** desktop - строка над разделом на компьютере; mobile - компактно в телефонной шапке. */
  variant: "desktop" | "mobile";
  className?: string;
}) {
  const { lang } = useLang();
  const en = lang === "en";
  const balance = useLiveCreditsBalance();
  const value = balance === null ? "-" : formatCredits(balance);
  const label = subscriptionButtonLabel(subscribed, en);
  return (
    <div
      data-testid={"cabinet-billing-bar-" + variant}
      className={cn(
        "pointer-events-auto flex min-w-0 max-w-full items-center gap-2",
        variant === "desktop" ? "justify-end" : "ml-auto justify-end",
        className,
      )}
    >
      <span
        data-testid={"cabinet-billing-balance-" + variant}
        className={cn(
          "inline-flex min-w-0 shrink items-center gap-1.5 truncate rounded-full border border-border bg-background/80 px-2.5 text-[12px] tabular-nums text-muted-foreground backdrop-blur",
          variant === "desktop" ? "h-9 text-[13px]" : "h-9",
        )}
        aria-label={(en ? "Balance: " : "Баланс: ") + value + (en ? " credits" : " кр.")}
      >
        <Coins className="size-3.5 shrink-0" aria-hidden="true" />
        {variant === "desktop" ? <span>{en ? "Balance" : "Баланс"} ·</span> : null}
        <span className="font-semibold text-foreground">{value}</span>
        <span>{en ? "cr." : "кр."}</span>
      </span>
      <button
        type="button"
        data-testid={"cabinet-subscription-button-" + variant}
        onClick={onOpen}
        className={cn(
          "inline-flex h-9 shrink-0 cursor-pointer items-center justify-center whitespace-nowrap rounded-full bg-foreground px-3.5 text-[13px] font-semibold text-background transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          variant === "mobile" && "px-3 text-[12px]",
        )}
      >
        {label}
      </button>
    </div>
  );
}

/** Закреплённый пункт «Подписка и кредиты» внизу бокового меню и телефонной шторки. */
export function SidebarBillingLink({
  subscribed,
  balance,
  active,
  collapsed,
  onOpen,
}: {
  subscribed: boolean;
  balance?: number | null;
  active?: boolean;
  collapsed?: boolean;
  onOpen: () => void;
}) {
  const { lang } = useLang();
  const en = lang === "en";
  const live = useLiveCreditsBalance();
  const value = live ?? balance ?? null;
  const title = en ? "Subscription and credits" : "Подписка и кредиты";
  return (
    <button
      type="button"
      data-testid="sidebar-billing-link"
      onClick={onOpen}
      title={collapsed ? title : undefined}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex w-full min-w-0 cursor-pointer items-center gap-3 rounded-2xl border border-border bg-card text-left text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        collapsed ? "size-10 justify-center p-0" : "px-3 py-2.5",
        active && "bg-muted",
      )}
    >
      <Coins className="size-[18px] shrink-0" aria-hidden="true" />
      {collapsed ? (
        <span className="sr-only">{title}</span>
      ) : (
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-[14px] font-medium">{title}</span>
          <span className="truncate text-[12px] text-muted-foreground">
            {value === null ? "" : (en ? "Balance: " : "Баланс: ") + formatCredits(value) + (en ? " cr." : " кр.")}
            {value !== null ? " · " : ""}
            {subscriptionButtonLabel(subscribed, en)}
          </span>
        </span>
      )}
    </button>
  );
}
