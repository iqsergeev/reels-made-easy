import { useEffect, useId, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useLang } from "@/lib/i18n";
import {
  SOCIAL_CONNECT_SETUP_EN,
  SOCIAL_CONNECT_SETUP_EVENT,
  SOCIAL_CONNECT_SETUP_RU,
  type SocialConnectSetupRequest,
} from "@/lib/social-connect-setup";

const NAMES = { instagram: "Instagram", tiktok: "TikTok", facebook: "Facebook" } as const;

export function SocialConnectSetupForm({
  request,
  onContinue,
  lang,
}: {
  request: SocialConnectSetupRequest;
  onContinue?: (() => Promise<void>) | undefined;
  lang?: "ru" | "en" | undefined;
}) {
  const context = useLang();
  const en = (lang ?? context.lang) === "en";
  const id = useId();
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const name = NAMES[request.platform];

  const prepare = async () => {
    if (onContinue) {
      await onContinue();
      return;
    }
    const { startInstagramConnect } = await import("@/lib/instagram.functions");
    const res = await startInstagramConnect({
      data: {
        origin: window.location.origin,
        from: request.from,
        loginMethod: request.loginMethod ?? "instagram",
        platform: request.platform,
        another: request.another ?? false,
      },
    });
    if (!res.ok || !/^https:\/\//.test(res.url)) {
      setError(en ? "Key saved, but the login page could not be prepared. Try again." : "Ключ сохранён, но открыть вход пока не получилось. Попробуй ещё раз.");
      return;
    }
    setUrl(res.url);
  };

  const submit = async () => {
    if (busy) return;
    setError(null);
    if (!saved && !key.trim()) {
      setError(en ? "Paste the autoposting key." : "Вставь ключ автопостинга.");
      return;
    }
    setBusy(true);
    try {
      if (!saved) {
        const { saveZernioKey } = await import("@/lib/zernio-key.functions");
        const res = await saveZernioKey({ data: { key: key.trim() } });
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setSaved(true);
        setKey("");
      }
      await prepare();
    } catch {
      setError(en ? "Could not continue. Try again." : "Не получилось продолжить. Попробуй ещё раз.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-testid="social-connect-setup" className="w-full min-w-0 space-y-3 rounded-2xl border border-border bg-background p-3 text-left text-[13px] leading-snug text-foreground">
      <p>{en ? SOCIAL_CONNECT_SETUP_EN : SOCIAL_CONNECT_SETUP_RU}</p>
      {!saved ? (
        <>
          <ol className="list-decimal space-y-2 pl-5 text-muted-foreground">
            <li>
              <a href="https://zernio.com/signup" target="_blank" rel="noopener noreferrer" className="text-foreground underline underline-offset-2">
                {en ? "Create an autoposting account" : "Зарегистрируйся для автопостинга"}
              </a>
              {en ? " if you don't have one. The first 2 social accounts are free." : ", если у тебя ещё нет аккаунта. Первые 2 соцаккаунта бесплатны."}
            </li>
            <li>
              <a href="https://zernio.com/dashboard/api-keys" target="_blank" rel="noopener noreferrer" className="text-foreground underline underline-offset-2">
                {en ? "Open the key creation page" : "Открой страницу создания ключей"}
              </a>
              {en ? " and create a full-access key." : " и создай ключ с полным доступом."}
            </li>
            <li>{en ? "Paste the key below." : "Вставь ключ в поле ниже."}</li>
          </ol>
          <label htmlFor={id} className="block font-medium">
            {en ? "Autoposting key" : "Ключ автопостинга"}
          </label>
          <input
            id={id}
            type="password"
            autoComplete="off"
            value={key}
            maxLength={400}
            disabled={busy}
            onChange={(e) => setKey(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void submit();
              }
            }}
            data-testid="social-connect-setup-key"
            className="h-11 w-full min-w-0 rounded-xl border border-border bg-card px-3 text-[16px] text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm"
          />
        </>
      ) : (
        <p role="status">{en ? "Key saved." : "Ключ сохранён."}</p>
      )}
      {url ? (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="social-connect-setup-login"
          className="flex min-h-11 w-full items-center justify-center rounded-xl bg-foreground px-4 py-2 text-sm font-semibold text-background"
        >
          {en ? "Sign in to " + name : "Войти в " + name}
        </a>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => void submit()}
          data-testid="social-connect-setup-submit"
          className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-foreground px-4 py-2 text-sm font-semibold text-background disabled:opacity-50"
        >
          {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : null}
          {saved ? (en ? "Continue" : "Продолжить") : en ? "Save and continue" : "Сохранить и продолжить"}
        </button>
      )}
      {error ? <p role="alert" className="text-foreground">{error}</p> : null}
    </div>
  );
}

export function SocialConnectSetupDialog({ onOpened }: { onOpened?: (() => void) | undefined }) {
  const [request, setRequest] = useState<(SocialConnectSetupRequest & { seq: number }) | null>(null);
  useEffect(() => {
    let seq = 0;
    const onRequest = (e: Event) => {
      const detail = (e as CustomEvent<SocialConnectSetupRequest>).detail;
      if (!detail) return;
      e.preventDefault();
      seq += 1;
      setRequest({ ...detail, seq });
    };
    window.addEventListener(SOCIAL_CONNECT_SETUP_EVENT, onRequest);
    return () => window.removeEventListener(SOCIAL_CONNECT_SETUP_EVENT, onRequest);
  }, []);
  const { lang } = useLang();
  return (
    <Dialog open={request !== null} onOpenChange={(open) => { if (!open) setRequest(null); }}>
      {request ? (
        <DialogContent
          data-testid="social-connect-setup-dialog"
          className="max-h-[90dvh] w-[min(calc(100vw-1.5rem),480px)] max-w-none overflow-y-auto rounded-3xl border-border bg-card p-5 text-foreground sm:rounded-3xl"
          onClick={(e) => {
            const target = e.target as HTMLElement;
            if (target.closest?.("[data-testid=social-connect-setup-login]")) onOpened?.();
          }}
        >
          <div className="pr-7">
            <DialogTitle>{(lang === "en" ? "Connect " : "Подключение ") + NAMES[request.platform]}</DialogTitle>
            <DialogDescription>
              {lang === "en" ? "This is only needed once." : "Это нужно сделать только один раз."}
            </DialogDescription>
          </div>
          <SocialConnectSetupForm key={request.seq} request={request} />
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
