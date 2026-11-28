import { useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Wordmark } from "@/components/Wordmark";
import { Input } from "@/components/ui/input";
import { requestPasswordReset } from "@/lib/auth";
import { authCopy } from "@/lib/auth-copy";
import { useLang } from "@/lib/i18n";

/** «Забыл пароль?»: почта → письмо со ссылкой на экран «Новый пароль». */
export function ForgotPasswordForm() {
  const { lang } = useLang();
  const copy = authCopy(lang);
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    const value = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) {
      setError(copy.emailTypo);
      return;
    }
    setBusy(true);
    const result = await requestPasswordReset(value, lang);
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setSentTo(value);
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-5 py-16">
      <Link to="/">
        <Wordmark className="text-lg" />
      </Link>
      <form method="post" action="/forgot-password" onSubmit={onSubmit} noValidate className="mt-8 w-full max-w-[420px] rounded-xl border border-border bg-card p-7">
        <h1 className="text-2xl">{copy.forgot.title}</h1>
        {sentTo ? (
          <p role="status" className="mt-4 text-sm text-foreground">
            {copy.forgot.sent(sentTo)}
          </p>
        ) : (
          <>
            <p className="mt-2 text-sm text-muted-foreground">{copy.forgot.lead}</p>
            <label className="mt-6 flex flex-col gap-1.5 text-sm text-muted-foreground">
              {copy.email}
              <Input
                id="forgot-email"
                name="email"
                type="email"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                aria-invalid={Boolean(error)}
                className="h-12 text-base md:text-base"
              />
            </label>
            {error && (
              <p role="alert" className="mt-4 text-sm text-destructive">
                {error}
              </p>
            )}
            <Button type="submit" variant="hero" size="xl" className="mt-6 w-full" disabled={busy}>
              {busy ? copy.busy : copy.forgot.submit}
            </Button>
          </>
        )}
        <p className="mt-5 text-center text-sm">
          <Link to="/login" className="inline-flex min-h-10 items-center text-brand underline underline-offset-2">
            {copy.forgot.back}
          </Link>
        </p>
      </form>
    </div>
  );
}
