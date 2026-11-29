import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { CreditCard, LogOut, X } from "lucide-react";
import { currentEmail, signOut } from "@/lib/auth";
import { useLang } from "@/lib/i18n";
import { useT } from "@/lib/cabinet-i18n";
import { CURRENT_VERSION, formatChangelogDate } from "@/lib/changelog";
import { cn } from "@/lib/utils";
import { sheetCloseFocusClass } from "@/components/cabinet/sheet-close";
import { AccountSettings } from "./AccountSettings";
import { ChangelogPage, VersionRow } from "./ChangelogPage";
import { LanguageSettings } from "./LanguageSettings";
import { ThemePicker } from "./ThemePicker";
import { AutopilotMusicSettings } from "./AutopilotMusicSettings";
import { ReelsModeToggle } from "./ReelsModeToggle";
import { profileInitial, profileName } from "./ProfileMenu";
import { AccountHandleList, type HandleAccount } from "./AccountHandle";
import { SubscriptionUntil } from "./SubscriptionUntil";

/**
 * Настройки кабинета - модальное окно по центру (на телефоне - на весь экран), одна страница
 * с прокруткой, без бокового меню. Разделы серыми заголовками, под ними скруглённые карточки:
 * «Учётная запись» (аватар, имя, почта, тариф, «Выйти»), «Режимы» (режим Reels, музыка автопилота),
 * «Соцсети», затем язык, тема, почта, пароль, документы и версия. Открывается из меню профиля
 * («Мой аккаунт») и из пункта «Режимы» боковой панели.
 */
export function CabinetSettingsSheet({
  open,
  onClose,
  onSubscription,
  plan,
  subscriptionExpiresAt,
  accounts = [],
  onOpenSocials,
  passwordReset = false,
  verifyToken = null,
  focus,
  openChangelog = false,
}: {
  open: boolean;
  onClose: () => void;
  onSubscription?: (() => void) | undefined;
  /** Статус тарифа в карточке аккаунта (переехал из бывшего «Профиля»). */
  plan?: "active" | "demo" | undefined;
  subscriptionExpiresAt?: string | null | undefined;
  /** Подключённые соцсети: краткая сводка под карточкой аккаунта. */
  accounts?: HandleAccount[];
  onOpenSocials?: (() => void) | undefined;
  passwordReset?: boolean;
  verifyToken?: string | null;
  focus?: "email" | "password" | "direction" | "language" | "modes" | null;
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
        tabIndex={-1}
        className="absolute inset-0 flex flex-col overflow-hidden bg-background pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] shadow-2xl outline-none sm:inset-auto sm:left-1/2 sm:top-1/2 sm:h-[min(86vh,820px)] sm:w-[min(760px,calc(100vw-48px))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:border sm:border-border sm:p-0"
      >
        <div className="flex shrink-0 items-center justify-between px-5 py-4 sm:px-7">
          <h2 className="text-[17px] font-semibold">{t.settings.title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.settings.close}
            className={cn(
              "inline-flex size-9 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground",
              sheetCloseFocusClass,
            )}
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-5 pb-8 pt-1 sm:px-7">
          {changelog ? (
            <ChangelogPage onBack={() => setChangelog(false)} />
          ) : (
            <>
              <section id="settings-account" aria-labelledby="settings-account-title" className="scroll-mt-4">
                <h3 id="settings-account-title" className="px-1 text-[13px] font-semibold text-muted-foreground">
                  {t.settings.accountSection}
                </h3>
                <div className="mt-2 rounded-2xl border border-border bg-card p-4" data-testid="settings-account-card">
                  <div className="flex items-center gap-3">
                    <div
                      aria-hidden="true"
                      className="flex size-11 shrink-0 items-center justify-center rounded-full bg-foreground text-[15px] font-bold text-background"
                    >
                      {profileInitial(email)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14px] font-semibold tracking-wide">{profileName(email) || t.account.loading}</p>
                      <p className="truncate text-[13px] text-muted-foreground">{email ?? ""}</p>
                      {plan && (
                        <p className="mt-0.5 text-[13px] text-muted-foreground" data-testid="settings-plan">
                          {plan === "active" ? t.profile.planActive : t.profile.planDemo}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => void onSignOut()}
                      data-testid="settings-sign-out"
                      className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl border border-border px-3 text-[14px] font-medium text-destructive hover:bg-muted"
                    >
                      <LogOut className="size-4" aria-hidden="true" />
                      {t.account.signOut}
                    </button>
                  </div>
                  {plan === "active" && subscriptionExpiresAt ? (
                    <SubscriptionUntil
                      expiresAt={subscriptionExpiresAt}
                      onRenew={() => {
                        onClose();
                        onSubscription?.();
                      }}
                      className="mt-3"
                    />
                  ) : null}
                  {onSubscription && !(plan === "active" && subscriptionExpiresAt) && (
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
                </div>
              </section>

              <section id="settings-modes" aria-labelledby="settings-modes-title" className="mt-6 scroll-mt-4" data-testid="settings-modes">
                <h3 id="settings-modes-title" className="px-1 text-[13px] font-semibold text-muted-foreground">
                  {t.profile.title}
                </h3>
                <div className="mt-2 rounded-2xl border border-border bg-card p-4" data-testid="profile-reels-mode">
                  <ReelsModeToggle idPrefix="settings" />
                </div>
                <div className="mt-3 rounded-2xl border border-border bg-card p-4" data-testid="profile-autopilot-music">
                  <AutopilotMusicSettings />
                </div>
              </section>

              {onOpenSocials && (
                <section className="mt-6" data-testid="settings-socials-summary" aria-labelledby="settings-socials-title">
                  <h3 id="settings-socials-title" className="px-1 text-[13px] font-semibold text-muted-foreground">
                    {t.profile.socialsSummary}
                  </h3>
                  <div className="mt-2 rounded-2xl border border-border bg-card p-4">
                  {accounts.length ? (
                    <div className="mt-3">
                      <AccountHandleList accounts={accounts} />
                    </div>
                  ) : (
                    <p className="mt-2 text-[13px] text-muted-foreground">{t.profile.socialsEmpty}</p>
                  )}
                  <button
                    type="button"
                    onClick={onOpenSocials}
                    className="mt-3 inline-flex h-10 items-center rounded-xl border border-border px-3 text-[13px] font-medium hover:bg-muted"
                  >
                    {t.profile.openSocials}
                  </button>
                  </div>
                </section>
              )}

              <section className="mt-6" aria-labelledby="settings-account-group">
                <h3 id="settings-account-group" className="px-1 text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {t.account.settings}
                </h3>
                <div className="mt-2">
                  <LanguageSettings />
                  <section id="settings-theme" className="mt-6 scroll-mt-4" aria-label={t.onboardingShell.theme}>
                    <h3 className="px-1 text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">{t.onboardingShell.theme}</h3>
                    <div className="mt-2 rounded-2xl border border-border bg-card p-4">
                      <ThemePicker className="max-w-[420px]" />
                      <p className="mt-3 text-sm text-muted-foreground">{t.settings.themeNote}</p>
                    </div>
                  </section>
                  <AccountSettings passwordReset={passwordReset} verifyToken={verifyToken} />
                </div>
              </section>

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
