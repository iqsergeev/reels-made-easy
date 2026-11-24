import { useState } from "react";
import { Facebook, Instagram, LoaderCircle, Share2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { ProfileGate } from "./ProfileGate";
import { useT, type CabinetDict } from "@/lib/cabinet-i18n";
import { useLang } from "@/lib/i18n";
import { addonPrice, type AccountAccess } from "@/lib/account-addons";
import { profileAnchor } from "@/lib/profile-sections";
import {
  SOCIAL_NETWORKS,
  accountLabel,
  canReconnectViaFacebook,
  type SocialAccounts,
  type SocialNetworkId,
} from "@/lib/social-networks";

export const INSTAGRAM_ACCOUNT_ANCHOR = profileAnchor("instagram");
export const TIKTOK_ACCOUNT_ANCHOR = profileAnchor("tiktok");
export const FACEBOOK_ACCOUNT_ANCHOR = profileAnchor("facebook");

function TikTokIcon({ className }: { className?: string | undefined }) {
  return (
    <svg
      {...(className ? { className } : {})}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M14.5 3h2.05c.2 1.86 1.3 3.5 3.2 4.22V9.4c-1.18.12-2.25-.2-3.2-.86v6.2a6.36 6.36 0 1 1-6.36-6.36c.22 0 .44.01.65.04v2.16a4.2 4.2 0 1 0 3.66 4.16V3Z" />
    </svg>
  );
}

function NetworkIcon({ id, className }: { id: string; className: string }) {
  if (id === "instagram") return <Instagram className={className} aria-hidden="true" />;
  if (id === "tiktok") return <TikTokIcon className={className} />;
  if (id === "facebook") return <Facebook className={className} aria-hidden="true" />;
  return <Share2 className={className} aria-hidden="true" />;
}

function networkTitle(t: CabinetDict, id: SocialNetworkId): string {
  if (id === "instagram") return t.calendar.networkInstagram;
  if (id === "facebook") return t.calendar.networkFacebook;
  return t.calendar.networkTiktok;
}

/**
 * Блок «Соцсети» в «Профиле»: по одному компактному ряду на сеть из SOCIAL_NETWORKS.
 * Длинные пояснения - одна строка под списком.
 */
export function SocialNetworksCard({
  accounts,
  addonsEnforced = false,
  onOpenPlan,
}: {
  accounts: SocialAccounts;
  addonsEnforced?: boolean;
  /** Подписки нет: кнопок «Подключить» нет, показываем, что подключение откроется после подписки. */
  onOpenPlan?: (() => void) | undefined;
}) {
  const t = useT();
  const { lang } = useLang();
  const price = addonPrice(lang);
  const day = (iso: string) => new Date(iso).toLocaleDateString(t.locale, { day: "numeric", month: "long" });
  const coveredLine = (access: AccountAccess): string | null => {
    if (!access.covered || !("until" in access)) return null;
    if (access.reason === "grandfathered") return t.addons.grandfatheredUntil(day(access.until), price);
    return access.cancelled ? t.addons.cancelledUntil(day(access.until)) : t.addons.paidUntil(day(access.until));
  };
  const [confirm, setConfirm] = useState<SocialNetworkId | null>(null);
  const confirmTitle = confirm ? networkTitle(t, confirm) : "";

  return (
    <section aria-label={t.socials.title} className="mb-6 max-w-[720px] scroll-mt-20">
      <h3 className="text-[17px] font-semibold">{t.socials.title}</h3>
      <div className="mt-3 overflow-hidden rounded-lg border border-border bg-card">
        {SOCIAL_NETWORKS.map((network, index) => {
          const account = accounts[network.id];
          const username = account?.username?.trim() ?? "";
          const connected = Boolean(username);
          const busy = Boolean(account?.busy);
          const showConnect =
            network.connectable &&
            !connected &&
            Boolean(account?.onConnect) &&
            account?.connectEnabled !== false;
          // «Отключить» есть у любой подключённой сети (TikTok подключить отсюда нельзя, а отключить можно).
          const showDisconnect = connected && Boolean(account?.onDisconnect);
          const title = networkTitle(t, network.id);
          const musicAccess =
            connected && network.id === "instagram" ? (account?.musicAccess ?? null) : null;
          const showReconnect = network.id === "instagram" && canReconnectViaFacebook(account);
          return (
            <div
              key={network.id}
              id={profileAnchor(network.id)}
              className={index > 0 ? "border-t border-border" : ""}
            >
              <div className="flex flex-nowrap items-center gap-2 px-3 py-2.5 sm:px-4">
                <NetworkIcon id={network.id} className="size-4 shrink-0 text-brand" />
                <span className="min-w-0 flex-1 truncate text-[13px] font-semibold sm:text-[14px]">
                  {connected ? accountLabel(network.id, username) : title}
                </span>
                <span
                  className={`inline-flex h-5 shrink-0 items-center rounded-full px-2 text-[10px] font-bold leading-none ${connected ? "bg-peach text-peach-foreground" : "bg-muted text-muted-foreground"}`}
                >
                  {connected ? t.igAccount.connected : t.igAccount.notConnected}
                </span>
                {showConnect ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 shrink-0 px-2 text-[11px]"
                    disabled={busy}
                    aria-label={`${t.socials.connect} ${title}`}
                    onClick={account?.onConnect}
                  >
                    {busy && <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />}
                    {t.socials.connect}
                  </Button>
                ) : null}
                {showDisconnect ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 shrink-0 px-2 text-[11px] text-muted-foreground"
                    disabled={busy}
                    aria-label={`${t.socials.disconnect} ${title}`}
                    onClick={() => setConfirm(network.id)}
                  >
                    {busy && <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />}
                    {t.socials.disconnect}
                  </Button>
                ) : null}
              </div>
              {connected && account?.addon && account.addon.access.reason !== "free" && account.addon.access.reason !== "owner" ? (
                <div className="-mt-1 px-3 pb-2.5 pl-9 text-[12px] leading-snug sm:px-4 sm:pl-10" data-testid={`addon-${network.id}`}>
                  {account.addon.access.covered ? (
                    <p className="text-muted-foreground">{coveredLine(account.addon.access)}</p>
                  ) : (
                    <>
                      <p className="text-muted-foreground">{t.addons.unpaid}</p>
                      {account.addon.onPay ? (
                        <Button
                          type="button"
                          variant="hero"
                          size="sm"
                          className="mt-1.5 h-8 px-3 text-[12px]"
                          disabled={Boolean(account.addon.busy)}
                          onClick={account.addon.onPay}
                          data-testid={`addon-pay-${network.id}`}
                        >
                          {account.addon.busy && <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />}
                          {account.addon.busy ? t.addons.opening : t.addons.payCta(price)}
                        </Button>
                      ) : null}
                    </>
                  )}
                  {account.addon.notice ? (
                    <p role={account.addon.notice.kind === "error" ? "alert" : "status"} className={`mt-1 ${account.addon.notice.kind === "error" ? "text-destructive" : "text-brand"}`}>
                      {account.addon.notice.text}
                    </p>
                  ) : null}
                </div>
              ) : null}
              {network.id === "instagram" ? (
                <div className="-mt-1 space-y-0.5 px-3 pb-2.5 pl-9 text-[12px] leading-snug text-muted-foreground sm:px-4 sm:pl-10">
                  {musicAccess === "available" ? (
                    <p data-testid="instagram-music-access">{t.socials.musicAvailable}</p>
                  ) : showReconnect ? (
                    <p>
                      <span data-testid="instagram-music-access">{t.socials.loginInstagram}</span>
                      {" · "}
                      <button
                        type="button"
                        className="font-semibold text-foreground underline underline-offset-2 disabled:opacity-60"
                        disabled={busy}
                        onClick={account?.onReconnectFacebook}
                      >
                        {t.socials.reconnectFacebook}
                      </button>
                    </p>
                  ) : null}
                  <p data-testid="instagram-music-hint">{t.socials.musicNeedsPage}</p>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
      {SOCIAL_NETWORKS.map((network) => {
        const account = accounts[network.id];
        const error = account?.error;
        if (!error && !account?.errorText) return null;
        const fallback =
          error === "disconnect"
            ? t.socials.disconnectError(networkTitle(t, network.id))
            : t.socials.connectErrors.generic(networkTitle(t, network.id));
        return (
          <p key={network.id} role="alert" className="mt-2 text-sm text-destructive">
            {account?.errorText || fallback}
          </p>
        );
      })}
      {onOpenPlan ? (
        <ProfileGate
          className="mt-3"
          text={t.socials.connectLocked}
          action={t.profile.toPlan}
          onAction={onOpenPlan}
        />
      ) : null}
      <p className="mt-2 text-[12px] leading-snug text-muted-foreground">{t.socials.hint}</p>
      {addonsEnforced ? (
        <p className="mt-1 text-[12px] leading-snug text-muted-foreground" data-testid="addon-hint">{t.addons.hint(price)}</p>
      ) : null}
      <AlertDialog open={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.socials.confirmTitle(confirmTitle)}</AlertDialogTitle>
            <AlertDialogDescription>{t.socials.confirmText(confirmTitle)}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.socials.confirmCancel}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const id = confirm;
                setConfirm(null);
                if (id) accounts[id]?.onDisconnect?.();
              }}
            >
              {t.socials.confirmOk}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
