import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { CreditCard, LogOut, Settings, X } from "lucide-react";
import { currentEmail, signOut } from "@/lib/auth";
import { useLang } from "@/lib/i18n";
import { useT } from "@/lib/cabinet-i18n";
import { CURRENT_VERSION, formatChangelogDate } from "@/lib/changelog";
import { cn } from "@/lib/utils";
import { AccountSettings } from "./AccountSettings";
import { ChangelogPage, VersionRow } from "./ChangelogPage";
import { LanguageSettings } from "./LanguageSettings";
import { ReferralCard } from "./ReferralCard";
import { ThemePicker } from "./ThemePicker";

/**
 * Настройки кабинета в формате Grok: выезжают шестерёнкой снизу боковой панели,
 * кружка аккаунта больше нет. Сверху карточка аккаунта, в группе «Аккаунт» - выход,
 * внизу - версия. Тема, язык, направление и реферальная ссылка - здесь же.
 */
export function SettingsGearButton({ onClick, className }: { onClick: () => void; className?: string }) {
  const t = useT();
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid="settings-open"
      aria-label={t.settings.title}
      title={t.settings.title}
      className={cn(
        "inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      <Settings className="size-5" aria-hidden="true" />
    </button>
  );
}

export function CabinetSettingsSheet({
  open,
  onClose,
  onSubscription,
  passwordReset = false,
  verifyToken = null,
  showReferral = true,
  focus,
  openChangelog = false,
}: {
  open: boolean;
  onClose: () => void;
  onSubscription?: (() => void) | undefined;
  passwordReset?: boolean;
  verifyToken?: string | null;
  showReferral?: boolean;
  focus?: "email" | "password" | "direction" | "language" | null;
  openChangelog?: boolean;
}) {
  const t = useT();
  const { lang } = useLang();
  const navigate = useNavigate();
  const [email, setEmail] = useState<string | null>(null);
  const [changelog, setChangelog] = useState(false);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    void currentEmail().then((value) => {
      if (alive) setEmail(value);
    });
    return () => {
      alive = false;
    };
  }, [open]);

  useEffect(() => {
    if (!open) {
      setChangelog(false);
      return;
    }
    if (openChangelog) setChangelog(true);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !focus) return;
    const id = focus === "direction" ? "settings-direction" : focus === "language" ? "settings-language" : `settings-${focus}`;
    const timer = window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: "start" }), 50);
    return () => window.clearTimeout(timer);
  }, [open, focus, changelog]);

  if (!open) return null;

  const initials = email ? email.slice(0, 2).toUpperCase() : "—";

  async function onSignOut() {
    await signOut();
    void navigate({ to: "/" });
  }

  return (
    <div className="fixed inset-0 z-[100]" data-testid="cabinet-settings-sheet">
      <button type="button" aria-label={t.settings.close} tabIndex={-1} className="absolute inset-0 cursor-default bg-black/50" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t.settings.title}
        className="absolute inset-y-0 right-0 flex w-[min(100vw,420px)] flex-col border-l border-border bg-background shadow-2xl"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-border px-4 py-3">
          <h2 className="text-[17px] font-semibold">{t.settings.title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.settings.close}
            className="inline-flex size-9 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          {changelog ? (
            <ChangelogPage onBack={() => setChangelog(false)} />
          ) : (
            <>
              <section className="rounded-2xl border border-border bg-card p-4" data-testid="settings-account-card">
                <div className="flex items-center gap-3">
                  <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-secondary text-[13px] font-bold">
                    {initials}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-[15px] font-semibold">{email ?? t.account.loading}</p>
                  </div>
                </div>
                {onSubscription && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onSubscription();
                    }}
                    className="mt-3 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-border text-[14px] font-medium hover:bg-muted"
                  >
                    <CreditCard className="size-4" aria-hidden="true" />
                    {t.account.subscription}
                  </button>
                )}
              </section>

              <section className="mt-6" aria-labelledby="settings-account-group">
                <h3 id="settings-account-group" className="px-1 text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {t.account.settings}
                </h3>
                <div className="mt-2">
                  <LanguageSettings />
                  <AccountSettings passwordReset={passwordReset} verifyToken={verifyToken} />
                  <button
                    type="button"
                    onClick={() => void onSignOut()}
                    data-testid="settings-sign-out"
                    className="mt-2 inline-flex h-11 w-full items-center gap-2 rounded-xl px-3 text-left text-[14px] font-medium text-destructive hover:bg-muted"
                  >
                    <LogOut className="size-4" aria-hidden="true" />
                    {t.account.signOut}
                  </button>
                </div>
              </section>

              <section id="settings-theme" className="mt-6 scroll-mt-4" aria-label={t.onboardingShell.theme}>
                <h3 className="px-1 text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">{t.onboardingShell.theme}</h3>
                <div className="mt-2 rounded-2xl border border-border bg-card p-4">
                  <ThemePicker className="max-w-[420px]" />
                  <p className="mt-3 text-sm text-muted-foreground">{t.settings.themeNote}</p>
                </div>
              </section>

              {showReferral !== false && (
                <div className="mt-6">
                  <ReferralCard />
                </div>
              )}

              <div className="mt-8 border-t border-border pt-4">
                <VersionRow onOpen={() => setChangelog(true)} />
                <p className="mt-1 px-1 text-[12px] text-muted-foreground">
                  {t.changelog.version(CURRENT_VERSION.version)} · {formatChangelogDate(CURRENT_VERSION.date, lang)}
                </p>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
