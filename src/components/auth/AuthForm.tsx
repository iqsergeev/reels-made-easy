import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Wordmark } from "@/components/Wordmark";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Checkbox } from "@/components/ui/checkbox";
import { AUTH_READY, hasSession, signIn, signUp, validate } from "@/lib/auth";
import { authCopy } from "@/lib/auth-copy";
import { useLang } from "@/lib/i18n";
import { leaveToCabinet, storeFormCredential } from "@/lib/credentials";

type Mode = "signin" | "signup";

export function AuthForm({ mode }: { mode: Mode }) {
  const { lang } = useLang();
  const copy = authCopy(lang);
  const screen = copy[mode];
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);

  // Уже вошёл (например, пришёл по ссылке «Войти» с лендинга) — сразу в кабинет,
  // а не на форму входа, которая выглядит как «сессия слетела».
  useEffect(() => {
    let alive = true;
    void hasSession().then((signedIn) => {
      if (alive && signedIn) void navigate({ to: "/cabinet", replace: true });
    });
    return () => {
      alive = false;
    };
  }, [navigate]);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setFormError("");
    const found = validate(email, password, lang);
    setErrors(found);
    if (found.email || found.password) return;
    if (mode === "signup" && !consent) {
      setFormError(copy.consentError);
      return;
    }

    setBusy(true);
    const result =
      mode === "signup" ? await signUp(email, password, lang) : await signIn(email, password, lang);

    if (result.ok) {
      // Форма остаётся на экране (кнопка занята) до полной навигации: пароль-менеджер
      // Safari/Chrome видит отправку формы и уход со страницы и предлагает сохранить пару.
      await storeFormCredential(form);
      leaveToCabinet();
      // Если переход почему-то не случился, кнопка не должна зависнуть.
      window.setTimeout(() => setBusy(false), 5000);
      return;
    }
    setBusy(false);
    setFormError(result.message);
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-5 py-16">
      <Link to="/">
        <Wordmark className="text-lg" />
      </Link>

      <form
        method="post"
        action={mode === "signup" ? "/register" : "/login"}
        onSubmit={onSubmit}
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
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            aria-invalid={Boolean(errors.email)}
            className="h-12 text-base md:text-base"
          />
          {errors.email && <span className="text-[13px] text-destructive">{errors.email}</span>}
        </label>

        <label className="mt-4 flex flex-col gap-1.5 text-sm text-muted-foreground">
          {copy.password}
          <PasswordInput
            id="auth-password"
            name="password"
            showLabel={copy.showPassword}
            hideLabel={copy.hidePassword}
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={copy.passwordPlaceholder}
            aria-invalid={Boolean(errors.password)}
            className="h-12 text-base md:text-base"
          />
          {errors.password && (
            <span className="text-[13px] text-destructive">{errors.password}</span>
          )}
        </label>

        {mode === "signin" && (
          <p className="mt-2 text-right text-sm">
            <Link
              to="/forgot-password"
              className="inline-flex min-h-10 items-center text-brand underline underline-offset-2"
            >
              {copy.forgotLink}
            </Link>
          </p>
        )}

        {mode === "signup" && (
          <label className="mt-5 flex items-start gap-3 text-[13px] text-muted-foreground">
            <Checkbox
              checked={consent}
              onCheckedChange={(v) => setConsent(v === true)}
              className="mt-0.5"
            />
            <span>
              {copy.consentBefore}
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
            </span>
          </label>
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
      </form>
    </div>
  );
}
