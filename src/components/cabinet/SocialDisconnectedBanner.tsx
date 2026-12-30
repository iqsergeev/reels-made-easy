import { AlertTriangle } from "lucide-react";
import { useLang } from "@/lib/i18n";

export type DisconnectedBannerItem = { accountId: string; platform: string; username: string };

const NETWORK: Record<string, string> = {
  instagram: "Instagram",
  tiktok: "TikTok",
  facebook: "Facebook",
};

const copy = {
  ru: {
    one: (net: string, who: string) => `Аккаунт ${net}${who} отключился.`,
    many: "Несколько аккаунтов соцсетей отключились:",
    hint: "Запланированные публикации не выйдут, пока ты не переподключишь его.",
    hintMany: "Запланированные публикации не выйдут, пока ты не переподключишь их.",
    button: "Переподключить",
  },
  en: {
    one: (net: string, who: string) => `The ${net}${who} account was disconnected.`,
    many: "Several social accounts were disconnected:",
    hint: "Scheduled posts will not go out until you reconnect it.",
    hintMany: "Scheduled posts will not go out until you reconnect them.",
    button: "Reconnect",
  },
};

/** Предупреждение вверху кабинета: соцсеть отключилась, нужна кнопка переподключения. */
export function SocialDisconnectedBanner({
  items,
  onReconnect,
  busy,
}: {
  items: DisconnectedBannerItem[];
  onReconnect: (item: DisconnectedBannerItem) => void;
  busy?: boolean;
}) {
  const { lang } = useLang();
  const t = lang === "en" ? copy.en : copy.ru;
  if (!items.length) return null;
  const label = (i: DisconnectedBannerItem) => {
    const net = NETWORK[i.platform] ?? i.platform;
    const who = i.username ? ` @${i.username.replace(/^@/, "")}` : "";
    return { net, who };
  };
  const first = items[0]!;
  const f = label(first);
  return (
    <div
      role="alert"
      data-testid="social-disconnected-banner"
      className="flex w-full min-w-0 flex-col gap-3 rounded-xl border border-border bg-card px-4 py-3 text-sm text-foreground sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-foreground" aria-hidden="true" />
        <p className="min-w-0 break-words leading-snug">
          {items.length === 1 ? (
            <>
              <span className="font-medium">{t.one(f.net, f.who)}</span> {t.hint}
            </>
          ) : (
            <>
              <span className="font-medium">{t.many}</span>{" "}
              {items
                .map((i) => {
                  const l = label(i);
                  return `${l.net}${l.who}`;
                })
                .join(", ")}
              {". "}
              {t.hintMany}
            </>
          )}
        </p>
      </div>
      <button
        type="button"
        data-testid="social-disconnected-reconnect"
        disabled={busy}
        onClick={() => onReconnect(first)}
        className="inline-flex h-9 w-full shrink-0 items-center justify-center rounded-full bg-foreground px-4 text-sm font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-60 sm:w-auto"
      >
        {t.button}
      </button>
    </div>
  );
}
