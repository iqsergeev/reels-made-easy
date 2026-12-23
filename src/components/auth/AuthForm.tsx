import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Wordmark } from "@/components/Wordmark";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  AUTH_READY,
  hasSession,
  requestEmailCode,
  validateEmail,
  verifyEmailCode,
  verifyEmailLinkHash,
} from "@/lib/auth";
import { authCopy } from "@/lib/auth-copy";
import { EMAIL_CODE_MAX_LENGTH, cleanCode, isCompleteCode, resendSecondsLeft } from "@/lib/auth-code";
import { isLinkExpired } from "@/lib/auth-return";
import { VERIFY_PATH, parseVerifyLink, parseVerifyTokenHash } from "@/lib/auth-verify-link";
import { useLang } from "@/lib/i18n";
import { AFTER_LOGIN_PATH, leaveToCabinet } from "@/lib/credentials";

type Mode = "signin" | "signup";
type Step = "email" | "code";

/**
 * Вход и регистрация без пароля: шаг 1 - почта (при регистрации ещё согласие), письмо с кодом;
 * шаг 2 - код из письма. Новая почта становится аккаунтом при первом верном коде.
 */
export function AuthForm({ mode, verifyLink = false }: { mode: Mode; verifyLink?: boolean }) {
  const { lang } = useLang();
  const copy = authCopy(lang);
  const screen = copy[mode];
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [consent, setConsent] = useState(false);
  const [emailError, setEmailError] = useState("");
  const [codeError, setCodeError] = useState("");
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [sentAt, setSentAt] = useState(0);
  const [now, setNow] = useState(0);
  const [confirmingLink, setConfirmingLink] = useState(false);
  const linkHash = useRef<string | null>(null);
  const canonicalLinkOpened = useRef(false);
  const linkSubmitting = useRef(false);

  // Уже вошёл (например, пришёл по ссылке «Войти» с лендинга) - сразу в кабинет,
  // а не на форму входа, которая выглядит как «сессия слетела».
  useEffect(() => {
    if (verifyLink && (canonicalLinkOpened.current || parseVerifyTokenHash(window.location.hash))) return;
    let alive = true;
    void hasSession().then((signedIn) => {
      if (alive && signedIn) void navigate({ href: AFTER_LOGIN_PATH, replace: true });
    });
    return () => {
      alive = false;
    };
  }, [navigate, verifyLink]);

  // Пришли по устаревшей ссылке из письма: говорим об этом, а не показываем молча пустую форму.
  useEffect(() => {
    if (isLinkExpired(window.location.search, window.location.hash)) {
      setFormError(copy.code.linkExpired);
    }
  }, [copy.code.linkExpired]);

  // Ссылка с кодом из письма (/auth/verify?code=...&email=...): код и почта подставляются,
  // проверка идёт сама. Код сразу убираем из адресной строки и никуда не пишем.
  const verifyStarted = useRef(false);
  useEffect(() => {
    if (!verifyLink || verifyStarted.current) return;
    verifyStarted.current = true;
    const tokenHash = parseVerifyTokenHash(window.location.hash);
    const link = parseVerifyLink(window.location.search);
    window.history.replaceState(window.history.state, "", VERIFY_PATH);
    if (tokenHash) {
      canonicalLinkOpened.current = true;
      linkHash.current = tokenHash;
      setConfirmingLink(true);
      return;
    }
    if (!link) return;
    if (link.email) setEmail(link.email);
    if (!link.email || !link.code) {
      if (link.code || link.email) setFormError(copy.code.linkBroken);
      return;
    }
    setStep("code");
    setCode(link.code);
    setBusy(true);
    void verifyEmailCode(link.email, link.code, lang).then((result) => {
      if (result.ok) {
        // Кнопка остаётся занятой до полной навигации в кабинет.
        leaveToCabinet();
        window.setTimeout(() => setBusy(false), 5000);
        return;
      }
      // Код не подошёл (истёк, уже использован): обычная форма с почтой, можно запросить новый.
      setBusy(false);
      setCode("");
      setStep("email");
      setFormError(copy.code.linkFailed);
    });
  }, [verifyLink, copy.code.linkBroken, copy.code.linkFailed, lang]);

  // Отсчёт до повторной отправки кода.
  useEffect(() => {
    if (step !== "code" || !sentAt) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [step, sentAt]);

  const secondsLeft = step === "code" && sentAt ? resendSecondsLeft(sentAt, now || sentAt) : 0;

  async function sendCode(): Promise<boolean> {
    setBusy(true);
    try {
      const result = await requestEmailCode(email, lang);
      if (!result.ok) {
        setFormError(result.message);
        return false;
      }
      setSentAt(Date.now());
      return true;
    } catch {
      setFormError(copy.sendCodeNetworkError);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function confirmEmailLink(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (linkSubmitting.current || !linkHash.current) return;
    linkSubmitting.current = true;
    const tokenHash = linkHash.current;
    linkHash.current = null;
    setBusy(true);
    setFormError("");
    const result = await verifyEmailLinkHash(tokenHash, lang);
    if (result.ok) {
      leaveToCabinet();
      window.setTimeout(() => { setBusy(false); setConfirmingLink(false); }, 5000);
      return;
    }
    setBusy(false);
    setConfirmingLink(false);
    setFormError(result.message);
  }

  async function onSubmitEmail(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError("");
    setNotice("");
    const found = validateEmail(email, lang) ?? "";
    setEmailError(found);
    if (found) return;
    if (mode === "signup" && !consent) {
      setFormError(copy.consentError);
      return;
    }
    if (await sendCode()) {
      setCode("");
      setCodeError("");
      setStep("code");
    }
  }

  async function onSubmitCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError("");
    setNotice("");
    if (!isCompleteCode(code)) {
      setCodeError(copy.code.incomplete);
      return;
    }
    setCodeError("");
    setBusy(true);
    const result = await verifyEmailCode(email, code, lang);
    if (result.ok) {
      // Кнопка остаётся занятой до полной навигации в кабинет.
      leaveToCabinet();
      // Если переход почему-то не случился, кнопка не должна зависнуть.
      window.setTimeout(() => setBusy(false), 5000);
      return;
    }
    setBusy(false);
    setFormError(result.message);
  }

  async function resend() {
    setFormError("");
    setNotice("");
    if (await sendCode()) {
      setCode("");
      setNotice(copy.code.resent);
    }
  }

  function changeEmail() {
    setStep("email");
    setCode("");
    setCodeError("");
    setFormError("");
    setNotice("");
    setSentAt(0);
  }

  const terms = (
    <>
      <Link
        to="/oferta"
        target="_blank"
        className="underline underline-offset-2 hover:text-foreground"
      >
        {copy.terms}
      </Link>
      {copy.consentAnd}
      <Link
        to="/privacy"
        target="_blank"
        className="underline underline-offset-2 hover:text-foreground"
      >
        {copy.privacy}
      </Link>
    </>
  );

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-5 py-16">
      <Link to="/">
        <Wordmark className="text-lg" />
      </Link>

      {confirmingLink ? (
        <form onSubmit={confirmEmailLink} className="mt-8 w-full max-w-[420px] rounded-xl border border-border bg-card p-7">
          <h1 className="text-2xl">{copy.code.confirmLink}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{copy.code.confirmLinkLead}</p>
          <Button type="submit" disabled={busy} className="mt-6 min-h-12 w-full">
            {busy ? copy.busy : copy.code.confirmLinkButton}
          </Button>
          <p className="mt-4 text-center text-xs text-muted-foreground" data-testid="auth-vpn-hint">{copy.vpnHint}</p>
        </form>
      ) : step === "email" ? (
        <form
          onSubmit={onSubmitEmail}
          noValidate
          className="mt-8 w-full max-w-[420px] rounded-xl border border-border bg-card p-7"
        >
          <h1 className="text-2xl">{screen.title}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{screen.lead}</p>

          {!AUTH_READY && (
            <p className="mt-5 rounded-lg border border-peach/60 bg-accent p-3 text-[13px] text-muted-foreground">
              {copy.accountsSoon}
            </p>
          )}

          <label className="mt-6 flex flex-col gap-1.5 text-sm text-muted-foreground">
            {copy.email}
            <Input
              id="auth-email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              aria-invalid={Boolean(emailError)}
              className="h-12 text-base md:text-base"
            />
            {emailError && <span className="text-[13px] text-destructive">{emailError}</span>}
          </label>

          {mode === "signup" ? (
            <label className="mt-5 flex items-start gap-3 text-[13px] text-muted-foreground">
              <Checkbox
                checked={consent}
                onCheckedChange={(v) => setConsent(v === true)}
                className="mt-0.5"
              />
              <span>
                {copy.consentBefore}
                {terms}
              </span>
            </label>
          ) : (
            <p className="mt-4 text-[13px] text-muted-foreground">
              {copy.consentNoteBefore}
              {terms}
            </p>
          )}

          {formError && (
            <p role="alert" className="mt-5 text-sm text-destructive">
              {formError}
            </p>
          )}

          <Button type="submit" variant="hero" size="xl" className="mt-6 w-full" disabled={busy}>
            {busy ? copy.busy : screen.submit}
          </Button>

          <p className="mt-5 text-center text-sm text-muted-foreground">
            {screen.switchText}{" "}
            <Link
              to={mode === "signup" ? "/login" : "/register"}
              className="inline-flex min-h-10 items-center text-brand underline underline-offset-2"
            >
              {screen.switchLink}
            </Link>
          </p>
          <p className="mt-4 text-center text-xs text-muted-foreground" data-testid="auth-vpn-hint">{copy.vpnHint}</p>
        </form>
      ) : (
        <form
          onSubmit={onSubmitCode}
          noValidate
          className="mt-8 w-full max-w-[420px] rounded-xl border border-border bg-card p-7"
        >
          <h1 className="text-2xl">{copy.code.title}</h1>
          <p className="mt-2 break-words text-sm text-muted-foreground">{copy.code.lead(email.trim())}</p>

          <label className="mt-6 flex flex-col gap-1.5 text-sm text-muted-foreground">
            {copy.code.label}
            <Input
              id="auth-code"
              name="code"
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete="one-time-code"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              maxLength={EMAIL_CODE_MAX_LENGTH + 2}
              value={code}
              onChange={(e) => setCode(cleanCode(e.target.value))}
              placeholder={copy.code.placeholder}
              aria-invalid={Boolean(codeError)}
              className="h-14 text-center text-2xl tracking-[0.3em] md:text-2xl"
            />
            {codeError && <span className="text-[13px] text-destructive">{codeError}</span>}
          </label>

          {formError && (
            <p role="alert" className="mt-5 text-sm text-destructive">
              {formError}
            </p>
          )}
          {notice && (
            <p role="status" className="mt-5 text-sm text-brand">
              {notice}
            </p>
          )}

          <Button type="submit" variant="hero" size="xl" className="mt-6 w-full" disabled={busy}>
            {busy ? copy.busy : copy.code.submit}
          </Button>

          <div className="mt-4 flex flex-col items-center gap-1 text-sm">
            <button
              type="button"
              onClick={() => void resend()}
              disabled={busy || secondsLeft > 0}
              className="inline-flex min-h-10 cursor-pointer items-center text-brand underline underline-offset-2 disabled:cursor-default disabled:text-muted-foreground disabled:no-underline"
            >
              {secondsLeft > 0 ? copy.code.resendIn(secondsLeft) : copy.code.resend}
            </button>
            <button
              type="button"
              onClick={changeEmail}
              disabled={busy}
              className="inline-flex min-h-10 cursor-pointer items-center text-muted-foreground underline underline-offset-2 hover:text-foreground"
            >
              {copy.code.changeEmail}
            </button>
          </div>
          <p className="mt-4 text-center text-xs text-muted-foreground" data-testid="auth-vpn-hint">{copy.vpnHint}</p>
        </form>
      )}
    </div>
  );
}
