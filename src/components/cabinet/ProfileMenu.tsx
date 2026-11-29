import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Check, ChevronRight, CreditCard, Globe, HandCoins, LifeBuoy, Lock, LogOut, UserRound } from "lucide-react";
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
import { currentEmail, saveLocale, signOut } from "@/lib/auth";
import { SUPPORT_TELEGRAM_URL } from "@/lib/cabinet-content";
import { useT } from "@/lib/cabinet-i18n";
import { useLang, type Lang } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const LANGS: Lang[] = ["ru", "en"];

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
  onPartner,
  collapsed = false,
  locked = false,
  onLocked,
}: {
  onAccount: () => void;
  onBilling: () => void;
  onPartner: () => void;
  /** Свёрнутая панель: виден только аватар. */
  collapsed?: boolean;
  /** До распаковки разделы закрыты: «Оплата» и «Партнерская программа» недоступны. «Мой аккаунт», «Язык», «Поддержка» и «Выйти» работают всегда. */
  locked?: boolean;
  /** Нажатие на закрытый пункт: ведём в чат с распаковкой. */
  onLocked?: () => void;
}) {
  const t = useT();
  const { lang, setLang } = useLang();
  const navigate = useNavigate();
  const [email, setEmail] = useState<string | null>(null);
  const narrow = useNarrow();
  const [langOpen, setLangOpen] = useState(false);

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

  const pickLang = (id: Lang) => {
    if (id === lang) return;
    setLang(id);
    void saveLocale(id);
  };

  const langItem = (id: Lang) => (
    <DropdownMenuItem
      key={id}
      onSelect={() => pickLang(id)}
      className="min-h-10 cursor-pointer justify-between gap-3 rounded-lg px-3 py-2 text-[14px]"
      data-testid={`profile-menu-lang-${id}`}
    >
      {id === "ru" ? t.settings.russian : t.settings.english}
      {lang === id ? <Check className="size-4" aria-hidden="true" /> : null}
    </DropdownMenuItem>
  );

  const name = profileName(email);
  const itemClass = "min-h-10 cursor-pointer gap-3 rounded-lg px-3 py-2 text-[14px] [&_svg]:size-[18px]";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        data-testid="profile-menu-trigger"
        aria-label={t.profileMenu.trigger}
        title={collapsed ? (email ?? t.profileMenu.trigger) : undefined}
        className={cn(
          "flex cursor-pointer items-center rounded-xl text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-muted",
          collapsed ? "size-10 justify-center" : "w-full gap-3 px-2 py-2",
        )}
      >
        <Avatar email={email} className={collapsed ? "size-8 text-[13px]" : "size-9 text-[14px]"} />
        {!collapsed && (
          <span className="min-w-0 flex-1" data-testid="profile-block-text">
            <span className="block truncate text-[13px] font-semibold leading-4 tracking-wide">{name || t.account.loading}</span>
            <span className="block truncate text-[12px] leading-4 text-muted-foreground">{email ?? ""}</span>
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side={collapsed ? "right" : "top"}
        align={collapsed ? "end" : "start"}
        sideOffset={8}
        collisionPadding={12}
        data-testid="profile-menu"
        className="w-[min(280px,calc(100vw-24px))] rounded-2xl p-2 shadow-xl"
      >
        <div className="flex items-center gap-3 px-3 py-2" data-testid="profile-menu-header">
          <Avatar email={email} className="size-9 text-[14px]" />
          <div className="min-w-0">
            <p className="truncate text-[13px] font-semibold leading-4 tracking-wide">{name || t.account.loading}</p>
            <p className="truncate text-[12px] leading-4 text-muted-foreground">{email ?? ""}</p>
          </div>
        </div>
        <DropdownMenuSeparator className="mx-1 my-1.5" />
        <DropdownMenuItem onSelect={onAccount} className={itemClass} data-testid="profile-menu-account">
          <UserRound aria-hidden="true" />
          {t.profileMenu.account}
        </DropdownMenuItem>
        {/* До распаковки: замок и подсказка, нажатие ведёт в чат (как закрытые пункты меню). */}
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
          {locked && <Lock className="ml-auto !size-4" aria-label={t.nav.lockedHint} data-testid="profile-menu-billing-lock" />}
        </DropdownMenuItem>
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
          {locked && <Lock className="ml-auto !size-4" aria-label={t.nav.lockedHint} data-testid="profile-menu-partner-lock" />}
        </DropdownMenuItem>
        {narrow ? (
          <>
            <DropdownMenuItem
              onSelect={(e) => {
                e.preventDefault();
                setLangOpen((v) => !v);
              }}
              aria-expanded={langOpen}
              className={itemClass}
              data-testid="profile-menu-language"
            >
              <Globe aria-hidden="true" />
              {t.profileMenu.language}
              <ChevronRight className={cn("ml-auto transition-transform", langOpen && "rotate-90")} aria-hidden="true" />
            </DropdownMenuItem>
            {langOpen && (
              <div className="ml-6 border-l border-border pl-1" data-testid="profile-menu-lang-list">
                {LANGS.map(langItem)}
              </div>
            )}
          </>
        ) : (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger className={cn(itemClass, "[&>svg:last-child]:size-4")} data-testid="profile-menu-language">
              <Globe aria-hidden="true" />
              {t.profileMenu.language}
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent collisionPadding={12} className="w-44 rounded-xl p-1.5">
              {LANGS.map(langItem)}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        )}
        <DropdownMenuItem asChild className={itemClass}>
          <a href={SUPPORT_TELEGRAM_URL} target="_blank" rel="noopener noreferrer" data-testid="profile-menu-support">
            <LifeBuoy aria-hidden="true" />
            {t.profileMenu.support}
          </a>
        </DropdownMenuItem>
        <DropdownMenuSeparator className="mx-1 my-1.5" />
        <DropdownMenuItem onSelect={() => void onSignOut()} className={itemClass} data-testid="profile-menu-signout">
          <LogOut aria-hidden="true" />
          {t.profileMenu.signOut}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
