import { useT } from "@/lib/cabinet-i18n";
import { profileAnchor } from "@/lib/profile-sections";

export const TIKTOK_ACCOUNT_ANCHOR = profileAnchor("tiktok");

function TikTokIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M14.5 3h2.05c.2 1.86 1.3 3.5 3.2 4.22V9.4c-1.18.12-2.25-.2-3.2-.86v6.2a6.36 6.36 0 1 1-6.36-6.36c.22 0 .44.01.65.04v2.16a4.2 4.2 0 1 0 3.66 4.16V3Z" />
    </svg>
  );
}

/**
 * «TikTok-аккаунт» во вкладке «Профиль»: только статус и @username.
 * Подключение и автопубликация в TikTok не делаем.
 */
export function TikTokAccountCard({ username = "" }: { username?: string }) {
  const t = useT();
  const connected = Boolean(username);

  return (
    <section
      id={TIKTOK_ACCOUNT_ANCHOR}
      aria-label={t.ttAccount.title}
      className="mb-6 max-w-[720px] scroll-mt-20"
    >
      <h3 className="text-[17px] font-semibold">{t.ttAccount.title}</h3>
      <div className="mt-3 rounded-lg border border-border bg-card p-4 sm:p-5">
        <div className="min-w-0 text-sm">
          {connected ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <TikTokIcon className="size-4 shrink-0 text-brand" />
                <span className="break-all text-[15px] font-semibold">@{username}</span>
                <span className="inline-flex min-h-7 items-center rounded-full bg-peach px-2.5 text-[11px] font-bold text-peach-foreground">
                  {t.ttAccount.connected}
                </span>
              </div>
              <p className="mt-1.5 text-muted-foreground">{t.ttAccount.connectedNote}</p>
            </>
          ) : (
            <div className="text-[15px] font-semibold">{t.ttAccount.notConnected}</div>
          )}
        </div>
      </div>
    </section>
  );
}
