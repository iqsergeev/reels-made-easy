import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { FileText, MessageCircle } from "lucide-react";
import { Button, cabinetCtaLgClass } from "@/components/ui/button";
import { accountInfo } from "@/lib/auth";
import { EmailVerification } from "./EmailVerification";
import { useT } from "@/lib/cabinet-i18n";
import { SUPPORT_TELEGRAM_HANDLE, SUPPORT_TELEGRAM_URL } from "@/lib/cabinet-content";
import { settingsAnchor } from "@/lib/profile-sections";

const card = "mt-4 max-w-[720px] rounded-lg border border-border bg-card p-4 sm:p-5";

/**
 * Почта для входа и документы («Настройки аккаунта»). Бэкенд — только через src/lib/auth.ts.
 * Политика конфиденциальности на сайте есть только здесь, в «Документах».
 */
export function AccountSettings({
  verifyToken = null,
  minimal = false,
  onOpenSupport,
}: {
  verifyToken?: string | null | undefined;
  /** Внутри листа настроек (1.298): только почта и пароль - документы переехали в меню профиля, а поддержка осталась там же. */
  minimal?: boolean | undefined;
  /** Открыть встроенный чат поддержки. */
  onOpenSupport?: (() => void) | undefined;
}) {
  const t = useT();
  const [email, setEmail] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void accountInfo().then((info) => {
      if (!alive) return;
      setEmail(info.email);
    });
    return () => {
      alive = false;
    };
  }, []);

  return (
    <>
      <h2 id={settingsAnchor("email")} className="mt-7 scroll-mt-20 text-[17px]">
        {t.settings.emailTitle}
      </h2>
      <div className={card}>
        <p className="text-sm text-muted-foreground">
          {t.settings.current}{" "}
          <span className="break-all font-semibold text-foreground">{email ?? "…"}</span>
        </p>
        <EmailVerification verifyToken={verifyToken} />
        <p className="mt-4 text-sm text-muted-foreground">
          {t.settings.emailChangeSupport}{" "}
          <a
            href={SUPPORT_TELEGRAM_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-brand underline underline-offset-2"
          >
            {SUPPORT_TELEGRAM_HANDLE}
          </a>
        </p>
      </div>

      {!minimal && (
        <>
      <h2 id={settingsAnchor("documents")} className="mt-8 scroll-mt-20 text-[17px]">
        {t.settings.documents}
      </h2>
      <ul className={`${card} flex flex-col gap-3`}>
        <li>
          <Link
            to="/oferta"
            target="_blank"
            className="flex items-center gap-2 text-sm font-semibold underline-offset-2 hover:underline"
          >
            <FileText className="size-4 shrink-0 text-brand" aria-hidden="true" />
            {t.settings.offer}
          </Link>
        </li>
        <li>
          <Link
            to="/privacy"
            target="_blank"
            className="flex items-center gap-2 text-sm font-semibold underline-offset-2 hover:underline"
          >
            <FileText className="size-4 shrink-0 text-brand" aria-hidden="true" />
            {t.settings.privacy}
          </Link>
        </li>
      </ul>

      <h2 id="settings-support" className="mt-8 scroll-mt-20 text-[17px]">
        {t.settings.supportTitle}
      </h2>
      <div className={card}>
        <p className="text-sm text-muted-foreground">
          {t.settings.supportText}{" "}
          <span className="font-semibold text-foreground">{SUPPORT_TELEGRAM_HANDLE}</span>
        </p>
        <div className="mt-4 flex flex-wrap gap-2.5">
          {onOpenSupport ? (
            <Button
              type="button"
              size="lg"
              onClick={onOpenSupport}
              data-testid="account-open-support-chat"
              className={`sm:w-auto ${cabinetCtaLgClass} rounded-full bg-primary text-primary-foreground hover:opacity-90`}
            >
              <MessageCircle aria-hidden="true" />
              {t.settings.supportOpenChat}
            </Button>
          ) : null}
          <Button asChild variant="outline" size="lg" className={`sm:w-auto ${cabinetCtaLgClass} rounded-full border-border bg-card text-foreground hover:bg-muted`}>
            <a href={SUPPORT_TELEGRAM_URL} target="_blank" rel="noopener noreferrer">
              <MessageCircle aria-hidden="true" />
              {t.settings.supportButton}
            </a>
          </Button>
        </div>
      </div>
        </>
      )}
    </>
  );
}
