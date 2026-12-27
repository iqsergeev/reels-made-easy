import { useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  ChevronRight,
  Coins,
  CreditCard,
  FileText,
  History,
  HandCoins,
  Info,
  LifeBuoy,
  Lock,
  LogOut,
  MessageCircle,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { currentEmail, signOut } from "@/lib/auth";
import { SUPPORT_TELEGRAM_URL } from "@/lib/cabinet-content";
import { useCurrentVersion } from "@/lib/use-current-version";
import { useT } from "@/lib/cabinet-i18n";
import { cn } from "@/lib/utils";

/** Имя для блока профиля: часть почты до «@» и до «+метки», заглавными. */
export function profileName(email: string | null): string {
  if (!email) return "";
  const local = (email.split("@")[0] ?? "").split("+")[0] ?? "";
  return local.toUpperCase();
}

/** Одна буква для круглого аватара. */
export function profileInitial(email: string | null): string {
  const name = profileName(email);
  return name ? name.slice(0, 1) : "-";
}

/** Телефон и планшет: боковая панель живёт в шторке (до lg), боковому подменю там не хватает места. */
function useNarrow() {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mql = window.matchMedia("(max-width: 1023px)");
    const on = () => setNarrow(mql.matches);
    on();
    mql.addEventListener("change", on);
    return () => mql.removeEventListener("change", on);
  }, []);
  return narrow;
}

const ITEM_CLASS =
  "min-h-10 cursor-pointer gap-3 rounded-lg px-3 py-2 text-[14px] [&_svg]:size-[18px]";

/**
 * Пункт со стрелкой «>»: на компьютере - боковое подменю, на телефоне и планшете - список,
 * раскрывающийся прямо в меню (боковому подменю в шторке не хватает места).
 */
function MenuGroup({
  narrow,
  icon: Icon,
  label,
  testId,
  width = "w-52",
  children,
}: {
  narrow: boolean;
  icon: LucideIcon;
  label: string;
  testId: string;
  width?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  if (narrow) {
    return (
      <>
        <DropdownMenuItem
          onSelect={(e) => {
            e.preventDefault();
            setOpen((v) => !v);
          }}
          aria-haspopup="menu"
          aria-expanded={open}
          className={ITEM_CLASS}
          data-testid={testId}
        >
          <Icon aria-hidden="true" />
          {label}
          <ChevronRight
            className={cn("ml-auto transition-transform", open && "rotate-90")}
            aria-hidden="true"
          />
        </DropdownMenuItem>
        {open && (
          <div className="ml-6 border-l border-border pl-1" data-testid={`${testId}-list`}>
            {children}
          </div>
        )}
      </>
    );
  }
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger
        className={cn(ITEM_CLASS, "[&>svg:last-child]:size-4")}
        data-testid={testId}
      >
        <Icon aria-hidden="true" />
        {label}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent collisionPadding={12} className={cn(width, "rounded-xl p-1.5")}>
        {children}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

function Avatar({ email, className }: { email: string | null; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full bg-foreground font-bold text-background",
        className,
      )}
    >
      {profileInitial(email)}
    </span>
  );
}

/**
 * Блок профиля внизу боковой панели: аватар с первой буквой, имя заглавными, почта серым.
 * По нажатию открывает меню над ним. «Мой аккаунт» открывает бывшие настройки (шестерёнка),
 * остальные пункты ведут в существующие разделы кабинета.
 */
export function ProfileMenu({
  onAccount,
  onBilling,
  onHistory,
  onPartner,
  collapsed = false,
  locked = false,
  onLocked,
  onChangelog,
  onSupport,
  variant = "block",
}: {
  onAccount: () => void;
  onBilling: () => void;
  /** «История генераций»: сразу под «Оплатой». */
  onHistory?: () => void;
  onPartner: () => void;
  /** Свёрнутая панель: виден только аватар. */
  collapsed?: boolean;
  /** До распаковки разделы закрыты: «Оплата» и «Партнерская программа» недоступны. «Мой аккаунт», «Язык», «Поддержка» и «Выйти» работают всегда. */
  locked?: boolean;
  /** Нажатие на закрытый пункт: ведём в чат с распаковкой. */
  onLocked?: () => void;
  /** «О программе»: история обновлений (открывает «Мой аккаунт» на версиях). */
  onChangelog?: () => void;
  /** Встроенный чат поддержки xReels. */
  onSupport?: () => void;
  /** "avatar" - только круглый аватар (шапка телефона), меню открывается вниз; "block" - блок внизу панели. */
  variant?: "block" | "avatar";
}) {
  const t = useT();
  const [version, loadVersion] = useCurrentVersion();
  const navigate = useNavigate();
  const [email, setEmail] = useState<string | null>(null);
  const narrow = useNarrow();
  const avatarOnly = variant === "avatar";

  useEffect(() => {
    let alive = true;
    void currentEmail().then((value) => {
      if (alive) setEmail(value);
    });
    return () => {
      alive = false;
    };
  }, []);

  async function onSignOut() {
    await signOut();
    void navigate({ to: "/" });
  }

  const name = profileName(email);
  const itemClass = ITEM_CLASS;
  const subItemClass =
    "min-h-10 cursor-pointer gap-3 rounded-lg px-3 py-2 text-[14px] [&_svg]:size-4";

  return (
    <DropdownMenu modal={false} onOpenChange={(open) => open && loadVersion()}>
      <DropdownMenuTrigger
        data-testid={avatarOnly ? "profile-avatar-header" : "profile-menu-trigger"}
        aria-label={t.profileMenu.trigger}
        title={collapsed || avatarOnly ? (email ?? t.profileMenu.trigger) : undefined}
        className={cn(
          "flex cursor-pointer items-center rounded-xl text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-muted",
          avatarOnly
            ? "size-10 justify-center rounded-full"
            : collapsed
              ? "size-10 justify-center"
              : "w-full gap-3 px-2 py-2",
        )}
      >
        <Avatar
          email={email}
          className={collapsed || avatarOnly ? "size-8 text-[13px]" : "size-9 text-[14px]"}
        />
        {!collapsed && !avatarOnly && (
          <span className="min-w-0 flex-1" data-testid="profile-block-text">
            <span className="block truncate text-[13px] font-semibold leading-4 tracking-wide">
              {name || t.account.loading}
            </span>
            <span className="block truncate text-[12px] leading-4 text-muted-foreground">
              {email ?? ""}
            </span>
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side={avatarOnly ? "bottom" : collapsed ? "right" : "top"}
        align={avatarOnly ? "end" : collapsed ? "end" : "start"}
        sideOffset={8}
        collisionPadding={12}
        data-testid="profile-menu"
        className="w-[min(280px,calc(100vw-24px))] rounded-2xl p-2 shadow-xl"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
        }}
        // Тач в WebKit (iPhone/iPad): после касания браузер шлёт совместимое mousedown и переносит фокус на аватар.
        // Radix считал это кликом снаружи и сразу закрывал меню. Фокус на самом аватаре меню не закрывает;
        // повторное нажатие на аватар закрывает его как обычно, через переключатель.
        onFocusOutside={(event) => {
          const target = event.detail.originalEvent.target as HTMLElement | null;
          if (
            target?.closest?.(
              '[data-testid="profile-menu-trigger"],[data-testid="profile-avatar-header"]',
            )
          )
            event.preventDefault();
        }}
      >
        {/* Аватар с именем и почтой в шапке меню - тоже кнопка: ведёт в «Мой аккаунт». */}
        <DropdownMenuItem
          onSelect={onAccount}
          className="min-h-14 cursor-pointer gap-3 rounded-lg px-3 py-2"
          data-testid="profile-menu-header"
        >
          <Avatar email={email} className="size-9 text-[14px]" />
          <div className="min-w-0">
            <p className="truncate text-[13px] font-semibold leading-4 tracking-wide">
              {name || t.account.loading}
            </p>
            <p className="truncate text-[12px] leading-4 text-muted-foreground">{email ?? ""}</p>
          </div>
        </DropdownMenuItem>
        <DropdownMenuSeparator className="mx-1 my-1.5" />
        <DropdownMenuItem
          onSelect={onAccount}
          className={itemClass}
          data-testid="profile-menu-account"
        >
          <UserRound aria-hidden="true" />
          {t.profileMenu.account}
        </DropdownMenuItem>
        {/* До памяти: замок и подсказка, нажатие ведёт в чат (как закрытые пункты меню). */}
        <DropdownMenuItem
          onSelect={() => (locked ? onLocked?.() : onBilling())}
          disabled={locked && !onLocked}
          className={cn(itemClass, locked && "text-muted-foreground")}
          data-testid="profile-menu-billing"
          data-locked={locked || undefined}
          title={locked ? t.nav.lockedHint : undefined}
        >
          <CreditCard aria-hidden="true" />
          {t.profileMenu.billing}
          {locked && (
            <Lock
              className="ml-auto !size-4"
              aria-label={t.nav.lockedHint}
              data-testid="profile-menu-billing-lock"
            />
          )}
        </DropdownMenuItem>
        {onHistory && (
          <DropdownMenuItem
            onSelect={() => (locked ? onLocked?.() : onHistory())}
            disabled={locked && !onLocked}
            className={cn(itemClass, locked && "text-muted-foreground")}
            data-testid="profile-menu-history"
            data-locked={locked || undefined}
            title={locked ? t.nav.lockedHint : undefined}
          >
            <History aria-hidden="true" />
            {t.profileMenu.history}
            {locked && <Lock className="ml-auto !size-4" aria-label={t.nav.lockedHint} />}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem
          onSelect={() => (locked ? onLocked?.() : onPartner())}
          disabled={locked && !onLocked}
          className={cn(itemClass, locked && "text-muted-foreground")}
          data-testid="profile-menu-partner"
          data-locked={locked || undefined}
          title={locked ? t.nav.lockedHint : undefined}
        >
          <HandCoins aria-hidden="true" />
          {t.profileMenu.partner}
          {locked && (
            <Lock
              className="ml-auto !size-4"
              aria-label={t.nav.lockedHint}
              data-testid="profile-menu-partner-lock"
            />
          )}
        </DropdownMenuItem>
        <MenuGroup
          narrow={narrow}
          icon={LifeBuoy}
          label={t.profileMenu.support}
          testId="profile-menu-support"
          width="w-60"
        >
          {onSupport ? (
            <DropdownMenuItem
              onSelect={onSupport}
              className={subItemClass}
              data-testid="profile-menu-support-chat"
            >
              <MessageCircle aria-hidden="true" />
              {t.profileMenu.supportChat}
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem asChild className={subItemClass}>
              <a
                href={SUPPORT_TELEGRAM_URL}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="profile-menu-support-chat"
              >
                <MessageCircle aria-hidden="true" />
                {t.profileMenu.supportChat}
              </a>
            </DropdownMenuItem>
          )}
          <DropdownMenuItem asChild className={subItemClass}>
            <a
              href="/credits-pricing"
              target="_blank"
              rel="noopener noreferrer"
              data-testid="profile-menu-credits-pricing"
            >
              <Coins aria-hidden="true" />
              {t.profileMenu.creditsPricing}
            </a>
          </DropdownMenuItem>
          <MenuGroup
            narrow={narrow}
            icon={FileText}
            label={t.profileMenu.documents}
            testId="profile-menu-documents"
            width="w-60"
          >
            <DropdownMenuItem asChild className={subItemClass}>
              <a
                href="/oferta"
                target="_blank"
                rel="noopener noreferrer"
                data-testid="profile-menu-offer"
              >
                {t.settings.offer}
              </a>
            </DropdownMenuItem>
            <DropdownMenuItem asChild className={subItemClass}>
              <a
                href="/privacy"
                target="_blank"
                rel="noopener noreferrer"
                data-testid="profile-menu-privacy"
              >
                {t.settings.privacy}
              </a>
            </DropdownMenuItem>
          </MenuGroup>
          <DropdownMenuItem
            onSelect={() => onChangelog?.()}
            disabled={!onChangelog}
            className={subItemClass}
            data-testid="profile-menu-about"
          >
            <Info aria-hidden="true" />
            {t.profileMenu.about}
            {version ? ` · v${version}` : ""}
          </DropdownMenuItem>
        </MenuGroup>
        <DropdownMenuSeparator className="mx-1 my-1.5" />
        <DropdownMenuItem
          onSelect={() => void onSignOut()}
          className={itemClass}
          data-testid="profile-menu-signout"
        >
          <LogOut aria-hidden="true" />
          {t.profileMenu.signOut}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
