import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { KeyRound, LoaderCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { readAuthorizeParams, redirectWith, type AuthorizeParams } from "@/lib/mcp-oauth";
import { oauthApproveSession, oauthApproveWithKey, oauthCheckRequest } from "@/lib/mcp-oauth.functions";

/**
 * Страница входа OAuth для MCP xReels: сюда ИИ-клиент (Claude, ChatGPT, Grok) отправляет человека.
 * Вставь API-ключ xr_ из кабинета или, если уже вошёл, подтверди - создадим отдельный ключ под этот клиент.
 */
export const Route = createFileRoute("/oauth/authorize")({
  head: () => ({ meta: [{ title: "Подключение xReels" }, { name: "robots", content: "noindex, nofollow" }] }),
  validateSearch: (s: Record<string, unknown>) => s,
  component: AuthorizePage,
});

const PRIMARY = "h-11 w-full rounded-xl bg-foreground font-semibold text-background hover:bg-foreground/90";

function AuthorizePage() {
  const search = Route.useSearch();
  const [params] = useState<AuthorizeParams>(() => readAuthorizeParams(search as Record<string, unknown>));
  const [state, setState] = useState<{ status: "loading" } | { status: "bad" } | { status: "ready"; clientName: string }>({
    status: "loading",
  });
  const [email, setEmail] = useState<string | null>(null);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState<"session" | "key" | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    oauthCheckRequest({ data: params })
      .then((r) => alive && setState(r.ok ? { status: "ready", clientName: r.clientName } : { status: "bad" }))
      .catch(() => alive && setState({ status: "bad" }));
    supabase.auth
      .getSession()
      .then(({ data }) => alive && setEmail(data.session?.user.email ?? null))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [params]);

  async function approve(kind: "session" | "key") {
    if (busy) return;
    setBusy(kind);
    setError(null);
    try {
      const res =
        kind === "session" ? await oauthApproveSession({ data: params }) : await oauthApproveWithKey({ data: { ...params, apiKey: key } });
      if (!res.ok) {
        setError(res.error);
        setBusy(null);
        return;
      }
      window.location.assign(res.redirect);
    } catch {
      setError("Не получилось подключить. Попробуй ещё раз.");
      setBusy(null);
    }
  }

  const clientName = state.status === "ready" && state.clientName ? state.clientName : "ИИ-ассистент";

  return (
    <main className="flex min-h-dvh w-full items-center justify-center overflow-x-hidden bg-background px-4 py-10 text-foreground">
      <div className="w-full max-w-[420px] rounded-2xl border border-border bg-card p-6 dark:bg-muted" data-testid="oauth-card">
        <div className="flex justify-center">
          <img src="/favicon.svg" alt="xReels" className="size-14 rounded-2xl" />
        </div>
        {state.status === "loading" && (
          <p className="mt-6 flex items-center justify-center gap-2 text-[14px] text-muted-foreground">
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> Проверяем запрос…
          </p>
        )}
        {state.status === "bad" && (
          <>
            <h1 className="mt-5 text-center text-[20px] font-bold leading-tight">Ссылка на подключение не подходит</h1>
            <p className="mt-2 text-center text-[14px] leading-snug text-muted-foreground">
              Она устарела или неполная. Начни подключение xReels заново в своём ИИ-клиенте.
            </p>
          </>
        )}
        {state.status === "ready" && (
          <>
            <h1 className="mt-5 text-center text-[20px] font-bold leading-tight">Подключить xReels к {clientName}</h1>
            <p className="mt-2 text-center text-[14px] leading-snug text-muted-foreground">
              {clientName} получит доступ к твоему кабинету xReels: ролики, подложки, медиаплан и сборка роликов.
            </p>
            <p className="mt-3 rounded-xl border border-border bg-muted/60 px-3 py-2 text-center text-[13px] leading-snug text-muted-foreground" data-testid="oauth-full-access-note">
              Аккаунт подключается с полными правами. При необходимости отдельные действия можно отключить в настройках ключа.
            </p>

            {email && (
              <div className="mt-5 space-y-2">
                <p className="text-center text-[13px] text-muted-foreground">
                  Ты вошёл как <span className="font-medium text-foreground">{email}</span>
                </p>
                <Button type="button" className={PRIMARY} disabled={busy !== null} onClick={() => void approve("session")} data-testid="oauth-approve-session">
                  {busy === "session" && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}
                  Подтвердить и подключить
                </Button>
                <p className="pt-2 text-center text-[13px] text-muted-foreground">или вставь API-ключ</p>
              </div>
            )}

            <form
              className="mt-4 space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                void approve("key");
              }}
            >
              <label htmlFor="oauth-key" className="text-[13px] text-muted-foreground">
                API-ключ xReels
              </label>
              <input
                id="oauth-key"
                value={key}
                onChange={(e) => setKey(e.target.value)}
                placeholder="xr_..."
                autoComplete="off"
                spellCheck={false}
                className="h-11 w-full min-w-0 rounded-xl border border-border bg-background px-4 font-mono text-[16px] sm:text-[14px]"
                data-testid="oauth-key"
              />
              <Button
                type="submit"
                variant={email ? "outline" : "default"}
                className={email ? "h-11 w-full rounded-xl" : PRIMARY}
                disabled={busy !== null || !key.trim()}
                data-testid="oauth-approve-key"
              >
                {busy === "key" ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <KeyRound className="size-4" aria-hidden="true" />}
                Подключить по ключу
              </Button>
              <p className="text-center text-[13px] text-muted-foreground">
                Ключа нет?{" "}
                <a href="/cabinet?section=mcp" target="_blank" rel="noreferrer" className="font-medium text-foreground underline underline-offset-2">
                  Создай его в кабинете
                </a>
              </p>
            </form>

            {error && (
              <p role="alert" className="mt-3 text-center text-sm text-destructive">
                {error}
              </p>
            )}

            <button
              type="button"
              className="mt-4 w-full text-center text-[13px] text-muted-foreground underline-offset-2 hover:underline"
              onClick={() => window.location.assign(redirectWith(params.redirect_uri, { error: "access_denied", state: params.state }))}
            >
              Отмена
            </button>
          </>
        )}
      </div>
    </main>
  );
}
