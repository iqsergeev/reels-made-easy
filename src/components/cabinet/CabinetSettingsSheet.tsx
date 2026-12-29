import { useEffect, useState } from "react";
import { AvatarCreationProfileCard } from "./AvatarCreationEntry";
import { useNavigate } from "@tanstack/react-router";
import { CreditCard, LifeBuoy, LogOut, MessageCircle, X } from "lucide-react";
import { SUPPORT_TELEGRAM_HANDLE, SUPPORT_TELEGRAM_URL } from "@/lib/cabinet-content";
import { currentEmail, signOut } from "@/lib/auth";
import { useT } from "@/lib/cabinet-i18n";
import type { SubscriptionTier } from "@/lib/subscription";
import { cn } from "@/lib/utils";
import { sheetCloseFocusClass } from "@/components/cabinet/sheet-close";
import { AccountSettings } from "./AccountSettings";
import { ChangelogPage } from "./ChangelogPage";
import { ThemePicker } from "./ThemePicker";
import { LanguageSettings } from "./LanguageSettings";
import { TelegramSettingsCard } from "./TelegramConnect";
import { OkiActSettings } from "./OkiActSettings";
import { NotificationSettings } from "./NotificationSettings";
import { profileInitial, profileName } from "./ProfileMenu";

/**
 * Настройки кабинета - модальное окно по центру (на телефоне - на весь экран), одна страница
 * с прокруткой, без бокового меню. Разделы серыми заголовками, под ними скруглённые карточки:
 * «Учётная запись» (аватар, имя, почта, тариф, «Выйти»),
 * «Соцсети», затем язык, тема, Telegram, почта, пароль, документы и версия. Открывается из меню профиля
 * («Мой аккаунт»). «Режимов» больше нет: режим и музыка выбираются у каждого ролика в «Цехе».
 */
export function CabinetSettingsSheet({
  open,
  onClose,
  onSubscription,
  onSupport,
  plan,
  subscriptionTier,
  verifyToken = null,
  focus,
  openChangelog = false,
}: {
  open: boolean;
  onClose: () => void;
  /** Статус тарифа в карточке аккаунта (переехал из бывшего «Профиля»). */
  plan?: "active" | "demo" | undefined;
  subscriptionTier?: SubscriptionTier | null | undefined;
  onSubscription?: (() => void) | undefined;
  onSupport?: (() => void) | undefined;
  verifyToken?: string | null;
  focus?: "email" | "direction" | "language" | "modules" | null;
  openChangelog?: boolean;
}) {
  const t = useT();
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
    const id =
      focus === "direction"
        ? "settings-direction"
        : focus === "language"
          ? "settings-language"
          : focus === "modules"
            ? "settings-modules"
            : `settings-${focus}`;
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
        aria-label={t.profileMenu.account}
        tabIndex={-1}
        className="absolute inset-0 flex flex-col overflow-hidden bg-background pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] shadow-2xl outline-none sm:inset-auto sm:left-1/2 sm:top-1/2 sm:h-[min(86vh,820px)] sm:w-[min(760px,calc(100vw-48px))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:border sm:border-border sm:p-0"
      >
        <div className="flex shrink-0 items-center justify-between px-5 py-4 sm:px-7">
          <h2 className="text-[17px] font-semibold">{t.profileMenu.account}</h2>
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
                      {/* Почта здесь не повторяется: она показана один раз, ниже в «Почте для входа». */}
                      {plan && (
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[13px] text-muted-foreground" data-testid="settings-plan">
                          <span>{plan === "active" ? (subscriptionTier ? t.subscriptionPage.launch.active : t.profile.planActive) : t.profile.planDemo}</span>
                          {plan === "active" && subscriptionTier && (
                            <span
                              data-testid="settings-plan-badge"
                              className="inline-flex items-center rounded-full border border-border bg-[var(--pill)] px-2 py-0.5 text-[11px] font-medium text-foreground"
                            >
                              {t.subscriptionPage.launch[subscriptionTier]}
                            </span>
                          )}
                        </div>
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
                  {onSubscription && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onSubscription();
                      }}
                      data-testid="settings-subscription"
                      className="mt-3 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-border text-[14px] font-medium hover:bg-muted"
                    >
                      <CreditCard className="size-4" aria-hidden="true" />
                      {t.account.subscription}
                    </button>
                  )}
                </div>
              </section>

              <AccountSettings minimal verifyToken={verifyToken} />

              <AvatarCreationProfileCard onBeforeOpen={onClose} />

              <section id="settings-theme" className="mt-8 scroll-mt-4" aria-labelledby="settings-theme-title">
                <h2 id="settings-theme-title" className="text-[17px]">
                  {t.onboardingShell.theme}
                </h2>
                <div className="mt-4 rounded-2xl border border-border bg-card p-4">
                  <ThemePicker className="max-w-[420px]" />
                  <p className="mt-3 text-sm text-muted-foreground">{t.settings.themeNote}</p>
                </div>
              </section>

              <section id="settings-language" className="scroll-mt-4" data-testid="settings-language" aria-label={t.settings.language}>
                <LanguageSettings />
              </section>

              {/* 1.479: раздела «Голос OKI» в настройках больше нет (OKI как персонажа нет). Микрофон в чате работает как раньше. */}
              <TelegramSettingsCard />

              <NotificationSettings />

              <OkiActSettings />

              {onSupport ? (
                <section id="settings-support-sheet" className="mt-8 scroll-mt-4" aria-labelledby="settings-support-sheet-title">
                  <h2 id="settings-support-sheet-title" className="text-[17px]">
                    {t.profileMenu.support}
                  </h2>
                  <div className="mt-4 rounded-2xl border border-border bg-card p-4">
                    <p className="text-sm text-muted-foreground">
                      {t.settings.supportText}{" "}
                      <span className="font-semibold text-foreground">{SUPPORT_TELEGRAM_HANDLE}</span>
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onSupport();
                        }}
                        data-testid="settings-open-support-chat"
                        className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary px-4 text-[14px] font-semibold text-primary-foreground transition-colors hover:opacity-90"
                      >
                        <LifeBuoy className="size-4" aria-hidden="true" />
                        {t.settings.supportOpenChat}
                      </button>
                      <a
                        href={SUPPORT_TELEGRAM_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-border px-4 text-[14px] font-medium text-foreground transition-colors hover:bg-muted"
                      >
                        <MessageCircle className="size-4 text-muted-foreground" aria-hidden="true" />
                        {t.settings.supportButton}
                      </a>
                    </div>
                  </div>
                </section>
              ) : null}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
