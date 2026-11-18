import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { currentEmail, signOut } from "@/lib/auth";
import { useLang } from "@/lib/i18n";
import { useT } from "@/lib/cabinet-i18n";
import { CURRENT_VERSION, formatChangelogDate } from "@/lib/changelog";

/** Две буквы для кружка: начало адреса почты. */
function initials(email: string | null) {
  if (!email) return "-";
  return email.slice(0, 2).toUpperCase();
}

export function AccountMenu({
  onSettings,
  onSubscription,
  onChangelog,
}: {
  onSettings?: (() => void) | undefined;
  /** «Подписка»: тариф, срок и оплата. */
  onSubscription?: (() => void) | undefined;
  /** Текущая версия: открывает «Историю обновлений». */
  onChangelog?: (() => void) | undefined;
}) {
  const navigate = useNavigate();
  const t = useT();
  const { lang } = useLang();
  const [email, setEmail] = useState<string | null>(null);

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

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t.account.trigger}
        className="flex size-9 cursor-pointer items-center justify-center rounded-full bg-secondary text-[13px] font-bold transition-colors hover:bg-muted"
      >
        {initials(email)}
      </DropdownMenuTrigger>
      {/* меню рисуется порталом в body, поэтому палитру кабинета несём с собой */}
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="truncate font-normal text-muted-foreground">
          {email ?? t.account.loading}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {onSubscription && (
          <DropdownMenuItem onSelect={onSubscription}>{t.account.subscription}</DropdownMenuItem>
        )}
        {onSettings && (
          <DropdownMenuItem onSelect={onSettings}>{t.account.settings}</DropdownMenuItem>
        )}
        {onChangelog && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onChangelog} className="flex-col items-start gap-0.5">
              <span>{t.changelog.version(CURRENT_VERSION.version)}</span>
              <span className="text-xs font-normal text-muted-foreground">
                {formatChangelogDate(CURRENT_VERSION.date, lang)}
              </span>
            </DropdownMenuItem>
          </>
        )}
        <DropdownMenuItem onSelect={() => void onSignOut()}>{t.account.signOut}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
