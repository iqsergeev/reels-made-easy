import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Wordmark } from "@/components/Wordmark";
import { PasswordInput } from "@/components/ui/password-input";
import { currentEmail, recoverySessionReady, setNewPassword } from "@/lib/auth";
import { authCopy } from "@/lib/auth-copy";
import { useLang } from "@/lib/i18n";

/**
 * Экран «Новый пароль» по ссылке из письма. Ссылка уже открыла сессию восстановления;
 * сохраняем пароль и сразу ведём в кабинет (человек вошёл).
 */
export function ResetPasswordForm() {
  const { lang } = useLang();
  const copy = authCopy(lang);
  const navigate = useNavigate();
  const [state, setState] = useState<"checking" | "ready" | "invalid" | "saved">("checking");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void recoverySessionReady().then(async (ok) => {
      if (!alive) return;
      setState(ok ? "ready" : "invalid");
      if (ok) {
        const value = await currentEmail();
        if (alive && value) setEmail(value);
      }
      // Токены из адреса больше не нужны - убираем их из строки и истории.
      if (window.location.hash) window.history.replaceState({}, "", window.location.pathname);
    });
    return () => {
      alive = false;
    };
  }, []);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (password.length < 8) return setError(copy.passwordShort);
    if (password !== repeat) return setError(copy.reset.mismatch);
    setBusy(true);
    const result = await setNewPassword(password, lang);
    setBusy(false);
    if (!result.ok) return setError(result.message);
    setState("saved");
    void navigate({ to: "/cabinet", replace: true });
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-5 py-16">
      <Link to="/">
        <Wordmark className="text-lg" />
      </Link>
      <form method="post" action="/reset-password" onSubmit={onSubmit} noValidate className="mt-8 w-full max-w-[420px] rounded-xl border border-border bg-card p-7">
        <h1 className="text-2xl">{copy.reset.title}</h1>
        {state === "checking" && <p className="mt-4 text-sm text-muted-foreground">{copy.reset.checking}</p>}
        {state === "saved" && (
          <p role="status" className="mt-4 text-sm text-brand">
            {copy.reset.saved}
          </p>
        )}
        {state === "invalid" && (
          <>
            <p role="alert" className="mt-4 text-sm text-destructive">
              {copy.reset.invalid}
            </p>
            <p className="mt-5 text-center text-sm">
              <Link to="/forgot-password" className="inline-flex min-h-10 items-center text-brand underline underline-offset-2">
                {copy.reset.again}
              </Link>
            </p>
          </>
        )}
        {state === "ready" && (
          <>
            <p className="mt-2 text-sm text-muted-foreground">{copy.reset.lead}</p>
            {email ? (
              <input
                type="email"
                id="reset-email"
                name="email"
                autoComplete="username"
                value={email}
                readOnly
                tabIndex={-1}
                aria-hidden="true"
                className="sr-only"
              />
            ) : null}
            <label className="mt-6 flex flex-col gap-1.5 text-sm text-muted-foreground">
              {copy.reset.newPassword}
              <PasswordInput
                id="reset-password"
                name="password"
                showLabel={copy.showPassword}
                hideLabel={copy.hidePassword}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={copy.passwordPlaceholder}
                className="h-12 text-base md:text-base"
              />
            </label>
            <label className="mt-4 flex flex-col gap-1.5 text-sm text-muted-foreground">
              {copy.reset.repeat}
              <PasswordInput
                id="reset-password-confirm"
                name="password-confirm"
                showLabel={copy.showPassword}
                hideLabel={copy.hidePassword}
                autoComplete="new-password"
                value={repeat}
                onChange={(e) => setRepeat(e.target.value)}
                className="h-12 text-base md:text-base"
              />
            </label>
            {error && (
              <p role="alert" className="mt-4 text-sm text-destructive">
                {error}
              </p>
            )}
            <Button type="submit" variant="hero" size="xl" className="mt-6 w-full" disabled={busy}>
              {busy ? copy.busy : copy.reset.submit}
            </Button>
          </>
        )}
      </form>
    </div>
  );
}
