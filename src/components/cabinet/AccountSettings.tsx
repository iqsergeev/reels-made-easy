import { useEffect, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { CheckCircle2, FileText, LoaderCircle, MessageCircle } from "lucide-react";
import { Button, cabinetCtaLgClass } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { accountInfo, changeEmail, changePassword, sendPasswordReset } from "@/lib/auth";
import { useLang } from "@/lib/i18n";
import { useT } from "@/lib/cabinet-i18n";
import { SUPPORT_TELEGRAM_HANDLE, SUPPORT_TELEGRAM_URL } from "@/lib/cabinet-content";
import { settingsAnchor } from "@/lib/profile-sections";
import {
  MIN_PASSWORD_LENGTH,
  hasEmailIdentity,
  validateNewEmail,
  validatePasswordChange,
  type PasswordErrors,
} from "@/lib/account-settings";

type Notice = { kind: "ok" | "error"; text: string } | null;

function NoticeLine({ notice }: { notice: Notice }) {
  if (!notice) return null;
  return (
    <p
      role={notice.kind === "error" ? "alert" : "status"}
      className={`mt-3 text-sm ${notice.kind === "error" ? "text-destructive" : "text-brand"}`}
    >
      {notice.kind === "ok" && (
        <CheckCircle2 className="mr-1.5 inline size-4 align-[-3px]" aria-hidden="true" />
      )}
      {notice.text}
    </p>
  );
}

function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string | undefined;
  children: React.ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1.5 text-sm text-muted-foreground">
      {label}
      {children}
      {error && <span className="text-[13px] text-destructive">{error}</span>}
    </label>
  );
}

const card = "mt-4 max-w-[720px] rounded-lg border border-border bg-card p-4 sm:p-5";

/**
 * Почта для входа, пароль и документы («Настройки аккаунта»). Бэкенд — только через src/lib/auth.ts.
 * Политика конфиденциальности на сайте есть только здесь, в «Документах».
 */
export function AccountSettings({ passwordReset = false }: { passwordReset?: boolean }) {
  const { lang } = useLang();
  const t = useT();
  const [email, setEmail] = useState<string | null>(null);
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [hasPassword, setHasPassword] = useState(true);

  const [newEmail, setNewEmail] = useState("");
  const [emailError, setEmailError] = useState<string>();
  const [emailNotice, setEmailNotice] = useState<Notice>(null);
  const [emailBusy, setEmailBusy] = useState(false);

  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [passwordErrors, setPasswordErrors] = useState<PasswordErrors>({});
  const [passwordNotice, setPasswordNotice] = useState<Notice>(null);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void accountInfo().then((info) => {
      if (!alive) return;
      setEmail(info.email);
      setPendingEmail(info.newEmail);
      setHasPassword(hasEmailIdentity(info.identities, info.provider));
    });
    return () => {
      alive = false;
    };
  }, []);

  // Пришёл по ссылке «сбросить пароль» из письма — текущий пароль не спрашиваем.
  const requireCurrent = hasPassword && !passwordReset;

  async function submitEmail(event: FormEvent) {
    event.preventDefault();
    setEmailNotice(null);
    const problem = validateNewEmail(newEmail, email, lang);
    setEmailError(problem ?? undefined);
    if (problem) return;
    setEmailBusy(true);
    const result = await changeEmail(newEmail, lang);
    setEmailBusy(false);
    if (!result.ok) {
      setEmailNotice({ kind: "error", text: result.message });
      return;
    }
    const target = newEmail.trim();
    setPendingEmail(target);
    setNewEmail("");
    setEmailNotice({
      kind: "ok",
      text: t.settings.emailSent(target, email),
    });
  }

  async function submitPassword(event: FormEvent) {
    event.preventDefault();
    setPasswordNotice(null);
    const errors = validatePasswordChange({ current, next, confirm }, requireCurrent, lang);
    setPasswordErrors(errors);
    if (Object.keys(errors).length > 0) return;
    setPasswordBusy(true);
    const result = await changePassword(requireCurrent ? current : null, next, lang);
    setPasswordBusy(false);
    if (!result.ok) {
      setPasswordNotice({ kind: "error", text: result.message });
      return;
    }
    setCurrent("");
    setNext("");
    setConfirm("");
    setHasPassword(true);
    setPasswordNotice({
      kind: "ok",
      text: t.settings.passwordSaved,
    });
  }

  async function requestReset() {
    setPasswordNotice(null);
    setResetBusy(true);
    const result = await sendPasswordReset(lang);
    setResetBusy(false);
    setPasswordNotice(
      result.ok
        ? {
            kind: "ok",
            text: t.settings.resetSent(email),
          }
        : { kind: "error", text: result.message },
    );
  }

  return (
    <>
      <h2 id={settingsAnchor("email")} className="mt-7 scroll-mt-20 text-[17px]">
        {t.settings.emailTitle}
      </h2>
      <form className={card} onSubmit={(event) => void submitEmail(event)} noValidate>
        <p className="text-sm text-muted-foreground">
          {t.settings.current}{" "}
          <span className="break-all font-semibold text-foreground">{email ?? "…"}</span>
          {pendingEmail && pendingEmail !== email && (
            <>
              <br />
              {t.settings.pending} <span className="break-all text-foreground">{pendingEmail}</span>
            </>
          )}
        </p>
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <Field label={t.settings.newEmail} error={emailError}>
              <Input
                type="email"
                inputMode="email"
                autoComplete="email"
                value={newEmail}
                placeholder="name@example.com"
                onChange={(event) => setNewEmail(event.target.value)}
                aria-invalid={Boolean(emailError)}
                className="h-12"
              />
            </Field>
          </div>
          <Button type="submit" size="lg" className="h-12 w-full sm:w-auto" disabled={emailBusy}>
            {emailBusy && <LoaderCircle className="animate-spin" aria-hidden="true" />}
            {t.settings.changeEmail}
          </Button>
        </div>
        <NoticeLine notice={emailNotice} />
      </form>

      <h2 id={settingsAnchor("password")} className="mt-8 scroll-mt-20 text-[17px]">
        {requireCurrent ? t.settings.passwordTitle : t.settings.setPasswordTitle}
      </h2>
      <form className={card} onSubmit={(event) => void submitPassword(event)} noValidate>
        {!hasPassword && (
          <p className="mb-4 text-sm text-muted-foreground">{t.settings.noPassword}</p>
        )}
        {passwordReset && hasPassword && (
          <p className="mb-4 text-sm text-muted-foreground">{t.settings.fromReset}</p>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          {requireCurrent && (
            <div className="sm:col-span-2 sm:max-w-[340px]">
              <Field label={t.settings.currentPassword} error={passwordErrors.current}>
                <Input
                  type="password"
                  autoComplete="current-password"
                  value={current}
                  onChange={(event) => setCurrent(event.target.value)}
                  aria-invalid={Boolean(passwordErrors.current)}
                  className="h-12"
                />
              </Field>
            </div>
          )}
          <Field label={t.settings.newPassword} error={passwordErrors.next}>
            <Input
              type="password"
              autoComplete="new-password"
              value={next}
              placeholder={t.settings.passwordPlaceholder(MIN_PASSWORD_LENGTH)}
              onChange={(event) => setNext(event.target.value)}
              aria-invalid={Boolean(passwordErrors.next)}
              className="h-12"
            />
          </Field>
          <Field label={t.settings.repeatPassword} error={passwordErrors.confirm}>
            <Input
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              aria-invalid={Boolean(passwordErrors.confirm)}
              className="h-12"
            />
          </Field>
        </div>
        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
          <Button type="submit" size="lg" className="h-12 w-full sm:w-auto" disabled={passwordBusy}>
            {passwordBusy && <LoaderCircle className="animate-spin" aria-hidden="true" />}
            {requireCurrent ? t.settings.changePassword : t.settings.savePassword}
          </Button>
          {requireCurrent && (
            <button
              type="button"
              className="cursor-pointer text-left text-sm text-muted-foreground underline underline-offset-2 hover:text-foreground disabled:opacity-60"
              onClick={() => void requestReset()}
              disabled={resetBusy}
            >
              {t.settings.forgot}
            </button>
          )}
        </div>
        <NoticeLine notice={passwordNotice} />
      </form>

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
        <Button asChild variant="hero" size="lg" className={`mt-4 sm:w-auto ${cabinetCtaLgClass}`}>
          <a href={SUPPORT_TELEGRAM_URL} target="_blank" rel="noopener noreferrer">
            <MessageCircle aria-hidden="true" />
            {t.settings.supportButton}
          </a>
        </Button>
      </div>
    </>
  );
}
