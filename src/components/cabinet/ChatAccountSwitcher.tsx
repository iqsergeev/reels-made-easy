import { Check, ChevronDown, ChevronUp, Plus, User } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PlatformIcon } from "./AccountHandle";
import { accountHandle, type ChatAccount } from "@/lib/chat-account";

export type ChatAccountLabels = {
  none: string;
  /** Пункт меню «Без аккаунта». */
  noAccount: string;
  connect: string;
  add: string;
  menuLabel: string;
};

/** Круглый аватар аккаунта: иконка площадки (своих аватаров соцсетей у нас нет). */
function AccountAvatar({
  account,
  className,
}: {
  account: ChatAccount | null;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "chat-account-avatar grid size-8 shrink-0 place-items-center rounded-full",
        className,
      )}
      aria-hidden="true"
    >
      {account ? (
        <PlatformIcon platform={account.platform} className="size-4" />
      ) : (
        <User className="size-4" />
      )}
    </span>
  );
}

/**
 * Шапка «Чата»: слева активный аккаунт (или «Нет аккаунта») с шевроном и выпадающим меню,
 * справа «Подключи аккаунт». Меню: «Добавить аккаунт», список подключённых, «Без аккаунта».
 */
export function ChatAccountSwitcher({
  accounts,
  active,
  labels,
  compact = false,
  onSelect,
  onConnect,
}: {
  accounts: ChatAccount[];
  active: ChatAccount | null;
  labels: ChatAccountLabels;
  compact?: boolean;
  onSelect: (id: string | null) => void;
  onConnect: () => void;
}) {
  return (
    <div
      className={cn(
        "flex min-w-0 shrink-0 items-center justify-between gap-2 px-3 py-2 sm:px-4",
        !compact && "chat-account-bar",
      )}
      data-testid="chat-account-bar"
    >
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            data-testid="chat-account-trigger"
            aria-label={labels.menuLabel}
            className={cn(
              "group inline-flex min-h-10 min-w-0 max-w-[70%] cursor-pointer items-center gap-2 rounded-full px-1.5 pr-2.5 text-left transition-colors hover:bg-muted",
              compact && "min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            )}
          >
            <AccountAvatar account={active} />
            <span
              className={cn("min-w-0 truncate", compact ? "text-[13px] font-medium text-muted-foreground" : "text-[15px] font-semibold text-foreground")}
              data-testid="chat-account-current"
            >
              {active ? accountHandle(active) : labels.none}
            </span>
            <ChevronDown
              className="size-4 shrink-0 text-muted-foreground group-data-[state=open]:hidden"
              aria-hidden="true"
            />
            <ChevronUp
              className="hidden size-4 shrink-0 text-muted-foreground group-data-[state=open]:block"
              aria-hidden="true"
            />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          sideOffset={6}
          collisionPadding={12}
          data-testid="chat-account-menu"
          className="chat-menu w-[min(320px,calc(100vw-24px))] rounded-2xl p-1.5"
        >
          <DropdownMenuItem
            data-testid="chat-account-add"
            onSelect={onConnect}
            className="chat-menu-item flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-3 text-[15px] font-semibold"
          >
            <Plus className="size-5 shrink-0" aria-hidden="true" />
            {labels.add}
          </DropdownMenuItem>
          {accounts.map((a) => {
            const on = active?.id === a.id;
            return (
              <DropdownMenuItem
                key={a.id}
                data-testid="chat-account-item"
                data-active={on ? "true" : undefined}
                onSelect={() => onSelect(a.id)}
                className={cn(
                  "chat-menu-item flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-3 text-[15px] font-medium",
                  on && "chat-account-active",
                )}
              >
                <AccountAvatar account={a} />
                <span className="min-w-0 flex-1 truncate">{accountHandle(a)}</span>
                {on && <Check className="size-4 shrink-0" aria-hidden="true" />}
              </DropdownMenuItem>
            );
          })}
          <DropdownMenuSeparator className="my-1.5" />
          <DropdownMenuItem
            data-testid="chat-account-none"
            onSelect={() => onSelect(null)}
            className={cn(
              "chat-menu-item flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-3 text-[15px] font-medium",
              !active && "chat-account-active",
            )}
          >
            <AccountAvatar account={null} />
            <span className="min-w-0 flex-1 truncate">{labels.noAccount}</span>
            {!active && <Check className="size-4 shrink-0" aria-hidden="true" />}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {!compact && accounts.length === 0 && (
        <button
          type="button"
          data-testid="chat-account-connect"
          onClick={onConnect}
          className="chat-account-connect inline-flex h-10 shrink-0 cursor-pointer items-center rounded-xl px-4 text-[15px] font-semibold transition-opacity hover:opacity-90"
        >
          {labels.connect}
        </button>
      )}
    </div>
  );
}
