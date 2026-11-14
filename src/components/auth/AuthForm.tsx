import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Wordmark } from "@/components/Wordmark";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { AUTH_READY, hasSession, signIn, signUp, validate } from "@/lib/auth";

type Mode = "signin" | "signup";

const COPY = {
  signin: {
    title: "Вход в кабинет",
    lead: "Партии, календарь и статистика — там же, где оставили.",
    submit: "Войти",
    switchText: "Ещё нет аккаунта?",
    switchLink: "Зарегистрироваться",
    switchTo: "/register",
  },
  signup: {
    title: "Создать аккаунт",
    lead: "Первая партия Reels — бесплатно. Карта не нужна.",
    submit: "Создать аккаунт",
    switchText: "Уже есть аккаунт?",
    switchLink: "Войти",
    switchTo: "/login",
  },
} as const;

export function AuthForm({ mode }: { mode: Mode }) {
  const copy = COPY[mode];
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

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError("");
    const found = validate(email, password);
    setErrors(found);
    if (found.email || found.password) return;
    if (mode === "signup" && !consent) {
      setFormError("Подтверди согласие с условиями и обработкой данных");
      return;
    }

    setBusy(true);
    const result =
      mode === "signup" ? await signUp(email, password) : await signIn(email, password);
    setBusy(false);

    if (result.ok) {
      void navigate({ to: "/cabinet" });
      return;
    }
    setFormError(result.message);
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-5 py-16">
      <Link to="/">
        <Wordmark className="text-lg" />
      </Link>

      <form
        onSubmit={onSubmit}
        noValidate
        className="mt-8 w-full max-w-[420px] rounded-xl border border-border bg-card p-7"
      >
        <h1 className="text-2xl">{copy.title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{copy.lead}</p>

        {!AUTH_READY && (
          <p className="mt-5 rounded-lg border border-peach/60 bg-accent p-3 text-[13px] text-muted-foreground">
            Аккаунты сейчас подключаем. Форма уже рабочая, но войти пока нельзя.
          </p>
        )}

        <label className="mt-6 flex flex-col gap-1.5 text-sm text-muted-foreground">
          Почта
          <Input
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            aria-invalid={Boolean(errors.email)}
            className="h-12"
          />
          {errors.email && <span className="text-[13px] text-destructive">{errors.email}</span>}
        </label>

        <label className="mt-4 flex flex-col gap-1.5 text-sm text-muted-foreground">
          Пароль
          <Input
            type="password"
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="от 8 символов"
            aria-invalid={Boolean(errors.password)}
            className="h-12"
          />
          {errors.password && (
            <span className="text-[13px] text-destructive">{errors.password}</span>
          )}
        </label>

        {mode === "signup" && (
          <label className="mt-5 flex items-start gap-3 text-[13px] text-muted-foreground">
            <Checkbox
              checked={consent}
              onCheckedChange={(v) => setConsent(v === true)}
              className="mt-0.5"
            />
            <span>
              Согласен с{" "}
              <Link
                to="/oferta"
                target="_blank"
                className="underline underline-offset-2 hover:text-foreground"
              >
                условиями использования
              </Link>{" "}
              и{" "}
              <Link
                to="/privacy"
                target="_blank"
                className="underline underline-offset-2 hover:text-foreground"
              >
                обработкой персональных данных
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
          {busy ? "Секунду…" : copy.submit}
        </Button>

        <p className="mt-5 text-center text-sm text-muted-foreground">
          {copy.switchText}{" "}
          <Link
            to={copy.switchTo}
            className="inline-flex min-h-10 items-center text-brand underline underline-offset-2"
          >
            {copy.switchLink}
          </Link>
        </p>
      </form>
    </div>
  );
}
