import { Instagram, LoaderCircle } from "lucide-react";
import { Button, cabinetCtaLgClass } from "@/components/ui/button";
import { useT } from "@/lib/cabinet-i18n";
import { SubscriptionUntil } from "./SubscriptionUntil";
import { profileAnchor } from "@/lib/profile-sections";

/** Якорь блока: после возврата с OAuth сразу прокручиваем сюда. */
export const INSTAGRAM_ACCOUNT_ANCHOR = profileAnchor("instagram");

/**
 * «Instagram-аккаунт» во вкладке «Настройки профиля». OAuth Zernio:
 * платным — сразу подключение и срок тарифа, остальным — только «Не подключён».
 */
export function InstagramAccountCard({
  username = "",
  autopostActive,
  busy = false,
  error = null,
  onConnect,
  onDisconnect,
  subscriptionExpiresAt = null,
  onRenew,
}: {
  username?: string;
  /** hasActiveSubscription: кнопка «Подключить» как в календаре. */
  autopostActive: boolean;
  busy?: boolean;
  error?: "connect" | "disconnect" | null;
  onConnect: () => void;
  onDisconnect: () => void;
  /** Конец оплаченного тарифа (только у платных). */
  subscriptionExpiresAt?: string | null;
  onRenew?: () => void;
}) {
  const t = useT();
  const connected = Boolean(username);

  return (
    <section
      id={INSTAGRAM_ACCOUNT_ANCHOR}
      aria-label={t.igAccount.title}
      className="mb-6 max-w-[720px] scroll-mt-20"
    >
      <h3 className="text-[17px] font-semibold">{t.igAccount.title}</h3>
      <div className="mt-3 rounded-lg border border-border bg-card p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 text-sm">
            {connected ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <Instagram className="size-4 shrink-0 text-brand" aria-hidden="true" />
                  <span className="break-all text-[15px] font-semibold">@{username}</span>
                  <span className="inline-flex min-h-7 items-center rounded-full bg-peach px-2.5 text-[11px] font-bold text-peach-foreground">
                    {t.igAccount.connected}
                  </span>
                </div>
                {autopostActive && (
                  <p className="mt-1.5 text-muted-foreground">{t.igAccount.connectedNote}</p>
                )}
              </>
            ) : (
              <>
                <div className="text-[15px] font-semibold">{t.igAccount.notConnected}</div>
                {/* Без подписки - только «Не подключён», без фразы про цену автопубликации. */}
                {autopostActive && (
                  <p className="mt-1.5 text-muted-foreground">{t.autopost.connectNeeded}</p>
                )}
              </>
            )}
          </div>
        </div>

        {autopostActive && subscriptionExpiresAt && (
          <SubscriptionUntil expiresAt={subscriptionExpiresAt} onRenew={onRenew} className="mt-4" />
        )}

        {autopostActive && !connected && (
          <div className="mt-5">
            <p className="mb-3 text-[13px] text-muted-foreground">{t.autopost.requirement}</p>
            <Button variant="hero" size="lg" className={`sm:w-auto ${cabinetCtaLgClass}`} disabled={busy} onClick={onConnect}>
              {busy ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <Instagram aria-hidden="true" />}
              {t.autopost.connect}
            </Button>
          </div>
        )}

        {connected && (
          <Button variant="ghost" size="lg" className="mt-4 -ml-4 w-full sm:w-auto" disabled={busy} onClick={onDisconnect}>
            {busy && <LoaderCircle className="animate-spin" aria-hidden="true" />}
            {t.calendar.disconnect}
          </Button>
        )}

        {error && (
          <p role="alert" className="mt-3 text-sm text-destructive">
            {error === "disconnect" ? t.calendar.disconnectError : t.autopost.error}
          </p>
        )}
      </div>
    </section>
  );
}
