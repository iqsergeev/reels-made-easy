import { lazy, Suspense, useState } from "react";
import { LoaderCircle } from "lucide-react";
import type { ChatAccount } from "@/lib/chat-account";
import type { ConnectPlatform } from "@/lib/instagram-connect";
import { openConnectTab } from "@/lib/social-connect";
import { PlatformIcon } from "./AccountHandle";
import { SOCIAL_CONNECT_SETUP_EN, SOCIAL_CONNECT_SETUP_RU } from "@/lib/social-connect-setup";

const SocialConnectSetupForm = lazy(() =>
  import("./SocialConnectSetup").then((m) => ({ default: m.SocialConnectSetupForm })),
);

export type OkiSocialConnectResult = {
  ok: boolean;
  error?: string | null;
  requiresSubscription?: boolean;
  needsSetup?: boolean;
};

export type OkiAccountConnectCardProps = {
  lang?: "ru" | "en" | undefined;
  socialAccounts?: ChatAccount[] | undefined;
  facebookPageName?: string | null | undefined;
  autopostActive?: boolean | undefined;
  onConnect?: ((platform: ConnectPlatform, another: boolean) => Promise<OkiSocialConnectResult>) | undefined;
  onPickSubscription?: (() => void) | undefined;
};

const PLATFORMS: readonly { id: ConnectPlatform; label: string }[] = [
  { id: "instagram", label: "Instagram" },
  { id: "tiktok", label: "TikTok" },
  { id: "facebook", label: "Facebook" },
];

async function defaultConnectSocial(
  platform: ConnectPlatform,
  another: boolean,
  lang: "ru" | "en",
): Promise<OkiSocialConnectResult> {
  try {
    const api = await import("@/lib/instagram.functions");
    await openConnectTab(async () => {
      const res = await api.startInstagramConnect({
        data: {
          origin: window.location.origin,
          from: "chat",
          loginMethod: "instagram",
          platform,
          another,
        },
      });
      if (!res.ok) throw new Error(res.error);
      return res.url;
    }, window);
    return { ok: true };
  } catch (e) {
    const code = e instanceof Error ? e.message : "";
    if (code === "multi_paid") {
      return {
        ok: false,
        error:
          lang === "en"
            ? "Connecting another account is available with a subscription."
            : "Ещё один аккаунт можно подключить по подписке.",
      };
    }
    if (code === "no_key") {
      return {
        ok: false,
        needsSetup: true,
        error: lang === "en" ? SOCIAL_CONNECT_SETUP_EN : SOCIAL_CONNECT_SETUP_RU,
      };
    }
    if (code === "limit") {
      return {
        ok: false,
        error:
          lang === "en"
            ? "Connected account limit reached. Contact support and we will help."
            : "Достигнут лимит подключённых аккаунтов. Напиши в поддержку - разберёмся.",
      };
    }
    return {
      ok: false,
      error:
        lang === "en"
          ? "Could not open the login window. Try again."
          : "Не удалось открыть окно входа. Попробуй ещё раз.",
    };
  }
}

/**
 * Подключение Instagram, TikTok и Facebook прямо внутри чата OKI.
 * Строгий монохром без упоминания сторонних сервисов.
 */
export function OkiAccountConnectCard({
  lang = "ru",
  socialAccounts = [],
  facebookPageName = null,
  autopostActive = true,
  onConnect,
  onPickSubscription,
}: OkiAccountConnectCardProps) {
  const en = lang === "en";
  const [busyPlatform, setBusyPlatform] = useState<ConnectPlatform | null>(null);
  const [openedPlatform, setOpenedPlatform] = useState<ConnectPlatform | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [setupPlatform, setSetupPlatform] = useState<ConnectPlatform | null>(null);

  const connectedItems: { key: string; platform: ConnectPlatform; label: string; platformName: string }[] = [];
  for (const acc of socialAccounts) {
    if (acc.platform !== "instagram" && acc.platform !== "tiktok") continue;
    const handle = acc.username.replace(/^@/, "").trim();
    if (!handle) continue;
    connectedItems.push({
      key: `${acc.platform}:${acc.id || handle}`,
      platform: acc.platform,
      label: `@${handle}`,
      platformName: acc.platform === "instagram" ? "Instagram" : "TikTok",
    });
  }
  if (facebookPageName?.trim()) {
    connectedItems.push({
      key: `facebook:${facebookPageName.trim()}`,
      platform: "facebook",
      label: facebookPageName.trim(),
      platformName: "Facebook",
    });
  }

  const hasPlatform = (platform: ConnectPlatform): boolean => {
    if (platform === "facebook") return Boolean(facebookPageName?.trim());
    return socialAccounts.some((acc) => acc.platform === platform);
  };

  async function handleConnect(platform: ConnectPlatform) {
    if (busyPlatform) return;
    setError(null);
    setSetupPlatform(null);
    setOpenedPlatform(null);
    const another = platform !== "facebook" && hasPlatform(platform);

    if (platform !== "instagram" && !autopostActive && !onConnect) {
      onPickSubscription?.();
      return;
    }

    setBusyPlatform(platform);
    try {
      const result = onConnect
        ? await onConnect(platform, another)
        : await defaultConnectSocial(platform, another, lang);
      if (result.ok) {
        setOpenedPlatform(platform);
      } else if (result.needsSetup) {
        setSetupPlatform(platform);
      } else if (result.error) {
        setError(result.error);
      }
    } catch {
      setError(
        en
          ? "Could not open the login window. Try again."
          : "Не удалось открыть окно входа. Попробуй ещё раз.",
      );
    } finally {
      setBusyPlatform(null);
    }
  }

  return (
    <div
      data-testid="oki-account-connect-card"
      className="w-full min-w-0 max-w-[440px] space-y-3 overflow-hidden rounded-2xl border border-border bg-card p-3.5 text-foreground"
    >
      {connectedItems.length > 0 ? (
        <div data-testid="oki-connected-accounts" className="space-y-1.5">
          <p className="text-[13px] font-medium text-muted-foreground">
            {en ? "Connected" : "Подключено"}
          </p>
          <ul className="space-y-1.5">
            {connectedItems.map((item) => (
              <li
                key={item.key}
                className="flex min-w-0 items-center gap-2 rounded-xl border border-border/80 bg-background/60 px-3 py-2 text-[14px]"
              >
                <PlatformIcon platform={item.platform} className="size-4 shrink-0 text-foreground" />
                <span className="min-w-0 flex-1 truncate font-medium text-foreground">{item.label}</span>
                <span className="shrink-0 text-[13px] text-muted-foreground">{item.platformName}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="space-y-2" role="group" aria-label={en ? "Connect social network" : "Подключить соцсеть"}>
        {PLATFORMS.map(({ id, label }) => {
          const isBusy = busyPlatform === id;
          const alreadyHas = hasPlatform(id);
          const locked = id !== "instagram" && !autopostActive;
          const actionText = isBusy
            ? en
              ? "Opening..."
              : "Открываю..."
            : locked
              ? en
                ? "Subscription"
                : "По подписке"
              : alreadyHas && id !== "facebook"
                ? en
                  ? "Add another"
                  : "Добавить ещё"
                : en
                  ? "Connect"
                  : "Подключить";

          return (
            <button
              key={id}
              type="button"
              data-testid={`oki-connect-${id}`}
              disabled={busyPlatform !== null}
              onClick={() => void handleConnect(id)}
              className="flex min-h-12 w-full min-w-0 cursor-pointer items-center justify-between gap-3 rounded-xl border border-border bg-background px-3.5 py-2.5 text-left text-[15px] font-medium text-foreground transition-colors hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <PlatformIcon platform={id} className="size-4 shrink-0 text-foreground" />
                <span className="truncate">{label}</span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-muted/60 px-3 py-1 text-[13px] font-medium text-foreground">
                {isBusy ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" /> : null}
                {actionText}
              </span>
            </button>
          );
        })}
      </div>

      {openedPlatform ? (
        <p
          role="status"
          data-testid="oki-connect-opened"
          className="rounded-xl border border-border bg-muted/50 px-3 py-2 text-[14px] leading-snug text-foreground"
        >
          {en
            ? "Login window opened - finish signing in and the account will show up here automatically."
            : "Окно входа открылось - заверши авторизацию, и аккаунт появится здесь автоматически."}
        </p>
      ) : null}

      {setupPlatform ? (
        <Suspense fallback={null}>
          <SocialConnectSetupForm
            key={setupPlatform}
            lang={lang}
            request={{ platform: setupPlatform, from: "chat", another: setupPlatform !== "facebook" && hasPlatform(setupPlatform) }}
          />
        </Suspense>
      ) : null}

      {error ? (
        <p
          role="alert"
          data-testid="oki-connect-error"
          className="rounded-xl border border-border bg-muted/60 px-3 py-2 text-[14px] leading-snug text-foreground"
        >
          {error}
        </p>
      ) : null}

      <p className="text-[13px] text-muted-foreground">
        {en ? "YouTube is coming later." : "YouTube добавим позже."}
      </p>
    </div>
  );
}
