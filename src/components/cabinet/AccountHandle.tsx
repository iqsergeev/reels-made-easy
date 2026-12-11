import { Facebook, Instagram, Share2 } from "lucide-react";
import { useT } from "@/lib/cabinet-i18n";
import { cn } from "@/lib/utils";
import type { PublishNetwork } from "@/lib/publish-targets";

export type HandleAccount = { platform: PublishNetwork; username: string };

function TikTokIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M14.5 3h2.05c.2 1.86 1.3 3.5 3.2 4.22V9.4c-1.18.12-2.25-.2-3.2-.86v6.2a6.36 6.36 0 1 1-6.36-6.36c.22 0 .44.01.65.04v2.16a4.2 4.2 0 1 0 3.66 4.16V3Z" />
    </svg>
  );
}

export function platformLabel(platform: PublishNetwork, t: { calendar: { networkInstagram: string; networkTiktok: string; networkFacebook?: string } }): string {
  if (platform === "instagram") return t.calendar.networkInstagram;
  if (platform === "facebook") return t.calendar.networkFacebook ?? "Facebook";
  return t.calendar.networkTiktok;
}

export function PlatformIcon({ platform, className }: { platform: PublishNetwork; className?: string }) {
  const cls = cn("size-3.5 shrink-0", className);
  if (platform === "instagram") return <Instagram className={cls} aria-hidden="true" />;
  if (platform === "facebook") return <Facebook className={cls} aria-hidden="true" />;
  if (platform === "tiktok") return <TikTokIcon className={cls} />;
  return <Share2 className={cls} aria-hidden="true" />;
}

/** Один аккаунт: иконка площадки и «@имя · Instagram». */
export function AccountHandle({
  account,
  className,
  compact = false,
}: {
  account: HandleAccount;
  className?: string;
  compact?: boolean;
}) {
  const t = useT();
  const name = account.username.replace(/^@/, "");
  const label = platformLabel(account.platform, t);
  return (
    <span
      className={cn("inline-flex min-w-0 max-w-full items-center gap-1 text-muted-foreground", compact && "text-[12px]", className)}
      data-testid="account-handle"
      data-platform={account.platform}
    >
      <PlatformIcon platform={account.platform} />
      <span className="min-w-0 truncate">
        @{name}
        <span className="text-muted-foreground/80"> · {label}</span>
      </span>
    </span>
  );
}

/** Список подключённых аккаунтов под заголовком «Мой контент» / «Календарь». */
export function AccountHandleList({ accounts, className }: { accounts: HandleAccount[]; className?: string }) {
  const unique = uniqueHandles(accounts);
  if (!unique.length) return null;
  return (
    <ul className={cn("mt-1 flex flex-wrap gap-x-3 gap-y-0.5", className)} data-testid="account-handles">
      {unique.map((acc) => (
        <li key={`${acc.platform}:${acc.username}`} className="min-w-0">
          <AccountHandle account={acc} compact />
        </li>
      ))}
    </ul>
  );
}

export function uniqueHandles(accounts: HandleAccount[]): HandleAccount[] {
  const out: HandleAccount[] = [];
  const seen = new Set<string>();
  for (const acc of accounts) {
    const name = acc.username.replace(/^@/, "").trim();
    if (!name) continue;
    const key = `${acc.platform}:${name.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ platform: acc.platform, username: name });
  }
  return out;
}
