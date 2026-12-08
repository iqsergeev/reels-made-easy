import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  Check,
  CircleCheck,
  ExternalLink,
  Facebook,
  Instagram,
  LoaderCircle,
  Plus,
  Send,
  Youtube,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { useIsMobile } from "@/hooks/use-mobile";
import { useLang } from "@/lib/i18n";
import {
  useZernioModuleLive,
  zernioAccountKey,
  type ZernioLiveAccount,
} from "@/lib/zernio-module-live";

/**
 * Модуль Zernio в разделе «Модули» (макет подключения аккаунта, одобрен владельцем 08.12 - внедрён как есть).
 * Боевой режим (без параметра, для всех пользователей):
 *   - список аккаунтов - настоящие подключённые соцсети кабинета (social_accounts + profiles), те же, что в «Социальных сетях»;
 *   - «Продолжить» - вход в соцсеть в новой вкладке (startInstagramConnect + openConnectTab, возврат ?ig=modules);
 *   - «Ждём подтверждения…» - опрос статусов и обновление при возврате на вкладку; появился новый аккаунт - «Аккаунт подключён»;
 *   - «Отключить» - серверная функция отключения из «Социальных сетей»;
 *   - YouTube - «Скоро», без серверной части.
 * Для разработки остаётся ?mock=zernio-<состояние> (только показ, без запросов):
 *   zernio-off | zernio-connected | zernio-picker | zernio-explain | zernio-waiting | zernio-success.
 */

export type ZernioMockState = "off" | "connected" | "picker" | "explain" | "waiting" | "success";

export type ZernioPlatform = "instagram" | "tiktok" | "facebook" | "youtube";

const PLATFORMS: ZernioPlatform[] = ["instagram", "tiktok", "facebook", "youtube"];

type ZernioAccount = { id: string; platform: ZernioPlatform; username: string; primary?: boolean };

/** Возврат из входа уже показан (один показ на одно возвращение). */
const SHOWN_RETURNS = new WeakSet<object>();

/** Мок подключённых аккаунтов (не данные владельца). */
const MOCK_ACCOUNTS: ZernioAccount[] = [
  { id: "ig-my-brand", platform: "instagram", username: "my.brand" },
  { id: "tt-my-brand", platform: "tiktok", username: "my.brand.tt" },
];

/** Мок аккаунта, который «подключается» в потоке. */
const MOCK_NEW_ACCOUNT: Record<ZernioPlatform, string> = {
  instagram: "brand.shop",
  tiktok: "new.brand.tt",
  facebook: "New Brand",
  youtube: "New Brand",
};

function TikTokGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M14.5 3h2.05c.2 1.86 1.3 3.5 3.2 4.22V9.4c-1.18.12-2.25-.2-3.2-.86v6.2a6.36 6.36 0 1 1-6.36-6.36c.22 0 .44.01.65.04v2.16a4.2 4.2 0 1 0 3.66 4.16V3Z" />
    </svg>
  );
}

function PlatformGlyph({ platform, className }: { platform: ZernioPlatform; className?: string }) {
  const cls = className ?? "size-4";
  if (platform === "instagram") return <Instagram className={cls} aria-hidden="true" />;
  if (platform === "facebook") return <Facebook className={cls} aria-hidden="true" />;
  if (platform === "youtube") return <Youtube className={cls} aria-hidden="true" />;
  return <TikTokGlyph className={cls} />;
}

const PLATFORM_NAME: Record<ZernioPlatform, string> = {
  instagram: "Instagram",
  tiktok: "TikTok",
  facebook: "Facebook",
  youtube: "YouTube",
};

const COPY = {
  ru: {
    role: "Автопостинг в соцсети",
    text: "Публикуй ролики в Instagram, TikTok и другие соцсети по расписанию из медиаплана.",
    notConnected: "Не подключено",
    connected: "Подключено",
    connectAccount: "Подключить аккаунт",
    accounts: "Аккаунты",
    active: "Активный",
    makeActive: (h: string) => `Сделать активным ${h}`,
    addAccount: "Добавить аккаунт",
    disconnect: "Отключить",
    pickerTitle: "Какую соцсеть подключить?",
    pickerLead: "Выбери соцсеть - дальше покажем, как пройдёт вход.",
    explainTitle: (p: string) => `Вход в ${p}`,
    explainText: (p: string) =>
      `Вход в ${p} откроется в новом окне. Войди там и разреши доступ - потом вернись сюда, мы дождёмся подтверждения.`,
    continue: "Продолжить",
    back: "Назад",
    cancel: "Отмена",
    waitingTitle: "Ждём подтверждения…",
    waitingText: (p: string) =>
      `Заверши вход в ${p} в новом окне. Как только подтвердишь, аккаунт появится здесь.`,
    openAgain: "Открыть окно ещё раз",
    successTitle: "Аккаунт подключён",
    successText: (h: string, p: string) =>
      h ? `${h} (${p}) теперь в модуле Zernio.` : `${p} теперь в модуле Zernio.`,
    done: "Готово",
    soon: "Скоро",
    byPlan: "По подписке",
    disconnectError: "Не получилось отключить. Попробуй ещё раз.",
    connectError: (p: string) => `Не получилось подключить ${p}. Попробуй ещё раз.`,
    confirmTitle: (h: string) => `Отключить ${h}?`,
    confirmText:
      "Автопубликация в этот аккаунт остановится. Подключить его снова можно в любой момент.",
    confirmYes: "Отключить",
  },
  en: {
    role: "Social media autoposting",
    text: "Schedule posts to Instagram, TikTok and other social networks from the media plan.",
    notConnected: "Not connected",
    connected: "Connected",
    connectAccount: "Connect account",
    accounts: "Accounts",
    active: "Active",
    makeActive: (h: string) => `Make ${h} active`,
    addAccount: "Add account",
    disconnect: "Disconnect",
    pickerTitle: "Which social network to connect?",
    pickerLead: "Pick a network - next we show how the login works.",
    explainTitle: (p: string) => `Log in to ${p}`,
    explainText: (p: string) =>
      `The ${p} login opens in a new window. Log in there and allow access - then come back here and we will wait for the confirmation.`,
    continue: "Continue",
    back: "Back",
    cancel: "Cancel",
    waitingTitle: "Waiting for confirmation…",
    waitingText: (p: string) =>
      `Finish logging in to ${p} in the new window. Once you confirm, the account shows up here.`,
    openAgain: "Open the window again",
    successTitle: "Account connected",
    successText: (h: string, p: string) =>
      h ? `${h} (${p}) is now in the Zernio module.` : `${p} is now in the Zernio module.`,
    done: "Done",
    soon: "Soon",
    byPlan: "With a plan",
    disconnectError: "Could not disconnect. Try again.",
    connectError: (p: string) => `Could not connect ${p}. Try again.`,
    confirmTitle: (h: string) => `Disconnect ${h}?`,
    confirmText: "Autoposting to this account will stop. You can connect it again at any time.",
    confirmYes: "Disconnect",
  },
};

function useCopy() {
  const { lang } = useLang();
  return lang === "en" ? COPY.en : COPY.ru;
}

function handleOf(a: { platform: ZernioPlatform; username: string }) {
  const u = a.username.replace(/^@/, "");
  return a.platform === "facebook" || a.platform === "youtube" ? u : `@${u}`;
}

/** Круглый аватар: иконка соцсети (своих аватаров соцсетей у нас нет), как в шапке «Чата». */
function AccountAvatar({ platform }: { platform: ZernioPlatform }) {
  return (
    <span
      aria-hidden="true"
      className="chat-account-avatar grid size-8 shrink-0 place-items-center rounded-full"
    >
      <PlatformGlyph platform={platform} className="size-4" />
    </span>
  );
}

type Step = "picker" | "explain" | "waiting" | "success" | "disconnect";

function mockNewAccount(platform: ZernioPlatform): ZernioAccount {
  return { id: `new-${platform}`, platform, username: MOCK_NEW_ACCOUNT[platform] };
}

function isFlowStep(s: ZernioMockState): s is Exclude<Step, "disconnect"> {
  return s === "picker" || s === "explain" || s === "waiting" || s === "success";
}

/**
 * Карточка Zernio. initial = null - боевая (аккаунты и вход через кабинет);
 * иначе показ состояния по ?mock= (для разработки): сами не переключаются по таймеру, запросов нет.
 */
export function ZernioConnectCard({ initial = null }: { initial?: ZernioMockState | null }) {
  const c = useCopy();
  const isMobile = useIsMobile();
  const liveCtx = useZernioModuleLive();
  const live = initial ? null : liveCtx;
  const frozen = useRef<ZernioMockState | null>(initial);
  const [mockAccounts, setAccounts] = useState<ZernioAccount[]>(() =>
    initial === "connected"
      ? MOCK_ACCOUNTS
      : initial === "success"
        ? [...MOCK_ACCOUNTS, mockNewAccount("instagram")]
        : [],
  );
  const accounts: ZernioAccount[] = live ? live.accounts : mockAccounts;
  const [activeId, setActiveId] = useState<string | null>(() =>
    initial === "connected" || initial === "success" ? (MOCK_ACCOUNTS[0]?.id ?? null) : null,
  );
  const [step, setStep] = useState<Step | null>(initial && isFlowStep(initial) ? initial : null);
  const [platform, setPlatform] = useState<ZernioPlatform>("instagram");
  const [pending, setPending] = useState<ZernioAccount | null>(null);
  const [flowError, setFlowError] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [toDisconnect, setToDisconnect] = useState<ZernioAccount | null>(null);
  const [disconnecting, setDisconnecting] = useState(false);
  const baseline = useRef<Set<string>>(new Set());
  const accountsRef = useRef(accounts);
  accountsRef.current = accounts;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Ждём подтверждения: входим в новой вкладке, здесь раз в 3 секунды перечитываем аккаунты.
  const liveRefresh = live?.refresh;
  useEffect(() => {
    if (!live || step !== "waiting" || !liveRefresh) return;
    let ticks = 0;
    const id = setInterval(() => {
      ticks += 1;
      if (ticks > 200) return clearInterval(id);
      void liveRefresh().catch(() => undefined);
    }, 3000);
    return () => clearInterval(id);
    // live меняется на каждый рендер кабинета, нужен только факт «боевой режим».
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(live), step, liveRefresh]);

  // Появился аккаунт, которого не было до входа: «Аккаунт подключён».
  useEffect(() => {
    if (!live || step !== "waiting") return;
    const fresh = live.accounts.find((a) => !baseline.current.has(zernioAccountKey(a)));
    if (fresh) {
      setPending(fresh);
      setPlatform(fresh.platform);
      setStep("success");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live?.accounts, step]);

  // Вернулись с входа в этой же вкладке (?ig=modules): успех или понятная ошибка.
  const returned = live?.returned ?? null;
  const returnError = live?.returnError ?? null;
  const returnBusy = live?.busy ?? false;
  useEffect(() => {
    if (!returned || SHOWN_RETURNS.has(returned.token) || returnBusy) return;
    SHOWN_RETURNS.add(returned.token);
    setPlatform(returned.platform);
    if (!returned.ok || returnError) {
      setListError(returnError ?? c.connectError(PLATFORM_NAME[returned.platform]));
      return;
    }
    setListError(null);
    setPending({ id: "returned", platform: returned.platform, username: returned.username });
    setStep("success");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [returned, returnError, returnBusy]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const connected = accounts.length > 0;
  const activeKey =
    activeId && accounts.some((a) => a.id === activeId)
      ? activeId
      : (accounts.find((a) => a.primary)?.id ?? accounts[0]?.id ?? null);

  /** «Открыть окно ещё раз»: тот же вход, без сброса того, что было до подключения. */
  const reopenLive = async () => {
    if (!live || platform === "youtube") return;
    const another =
      platform !== "facebook" && accountsRef.current.some((a) => a.platform === platform);
    const res = await live.connect(platform, another);
    if (!res.ok) setFlowError(res.error ?? c.connectError(PLATFORM_NAME[platform]));
  };

  const openPicker = () => {
    setFlowError(null);
    setStep("picker");
  };

  const pick = (p: ZernioPlatform) => {
    if (p === "youtube") return;
    if (live && p !== "instagram" && live.locked[p]) {
      setStep(null);
      live.onUpgrade();
      return;
    }
    setPlatform(p);
    setFlowError(null);
    setStep("explain");
  };

  /** Боевой вход: новая вкладка открывается сразу по клику, дальше ждём аккаунт в списке. */
  const proceedLive = async () => {
    if (!live || platform === "youtube") return;
    baseline.current = new Set(accountsRef.current.map(zernioAccountKey));
    setFlowError(null);
    const another =
      platform !== "facebook" && accountsRef.current.some((a) => a.platform === platform);
    const pr = live.connect(platform, another);
    setStep("waiting");
    const res = await pr;
    if (!res.ok) {
      setFlowError(res.error ?? c.connectError(PLATFORM_NAME[platform]));
      setStep("explain");
    }
  };

  const proceed = () => {
    if (live) return void proceedLive();
    // Макет: новое окно входа не открываем. Через пару секунд «подтверждение» приходит само.
    setStep("waiting");
    if (frozen.current === "waiting") return;
    timer.current = setTimeout(() => {
      const acc = mockNewAccount(platform);
      setPending(acc);
      // Аккаунт появляется в списке сразу на экране успеха - за окном уже «Подключено».
      setAccounts((prev) =>
        prev.some((a) => a.platform === acc.platform && a.username === acc.username)
          ? prev
          : [...prev, acc],
      );
      setActiveId((cur) => cur ?? acc.id);
      setStep("success");
    }, 2500);
  };

  const finish = () => {
    const acc = live
      ? null
      : (pending ?? (frozen.current === "success" ? mockNewAccount(platform) : null));
    if (acc) {
      setAccounts((prev) =>
        prev.some((a) => a.platform === acc.platform && a.username === acc.username)
          ? prev
          : [...prev, acc],
      );
      if (!activeId) setActiveId(acc.id);
    }
    setPending(null);
    setStep(null);
  };

  const closeFlow = () => {
    if (timer.current) clearTimeout(timer.current);
    if (step === "success") finish();
    else setStep(null);
  };

  const askDisconnect = (a: ZernioAccount) => {
    if (!live) return disconnect(a.id);
    setListError(null);
    setToDisconnect(a);
    setStep("disconnect");
  };

  const confirmDisconnect = async () => {
    if (!live || !toDisconnect) return;
    setDisconnecting(true);
    const res = await live
      .disconnect(toDisconnect as ZernioLiveAccount)
      .catch(() => ({ ok: false as const, error: null }));
    setDisconnecting(false);
    setToDisconnect(null);
    setStep(null);
    if (!res.ok) setListError(res.error ?? c.disconnectError);
  };

  const disconnect = (id: string) => {
    setAccounts((prev) => {
      const next = prev.filter((a) => a.id !== id);
      if (activeId === id) setActiveId(next[0]?.id ?? null);
      return next;
    });
  };

  // Успех: новый аккаунт (после «Продолжить» или для скрина ?mock=zernio-success).
  const successAccount: ZernioAccount = pending ?? mockNewAccount(platform);
  const successHandle = live && !successAccount.username ? "" : handleOf(successAccount);

  const body: ReactNode = (
    <>
      {step === "picker" && (
        <div data-testid="zernio-step-picker">
          <FlowHeader title={c.pickerTitle} lead={c.pickerLead} mobile={isMobile} />
          <ul className="mt-4 space-y-2">
            {PLATFORMS.map((p) => {
              const soon = p === "youtube";
              const byPlan = Boolean(
                live && p !== "instagram" && p !== "youtube" && live.locked[p],
              );
              return (
                <li key={p}>
                  <button
                    type="button"
                    onClick={() => pick(p)}
                    disabled={soon}
                    data-testid={`zernio-platform-${p}`}
                    className="flex min-h-12 w-full min-w-0 cursor-pointer items-center gap-3 rounded-xl border border-border bg-card px-3 text-left text-[15px] font-semibold hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60 dark:bg-muted dark:hover:bg-background"
                  >
                    <AccountAvatar platform={p} />
                    <span className="min-w-0 flex-1 truncate">{PLATFORM_NAME[p]}</span>
                    {(soon || byPlan) && (
                      <span
                        className="inline-flex min-h-6 shrink-0 items-center rounded-full border border-border bg-muted px-2 text-[11px] font-semibold text-muted-foreground dark:bg-background"
                        data-testid={`zernio-platform-badge-${p}`}
                      >
                        {soon ? c.soon : c.byPlan}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {step === "explain" && (
        <div data-testid="zernio-step-explain">
          <FlowHeader
            title={c.explainTitle(PLATFORM_NAME[platform])}
            lead={c.explainText(PLATFORM_NAME[platform])}
            mobile={isMobile}
            onBack={() => setStep("picker")}
            backLabel={c.back}
          />
          <div className="mt-4 flex items-center gap-3 rounded-xl border border-border bg-muted px-3 py-3 dark:bg-background">
            <AccountAvatar platform={platform} />
            <span className="min-w-0 flex-1 truncate text-[14px] font-medium">
              {PLATFORM_NAME[platform]}
            </span>
            <ExternalLink className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </div>
          {flowError && (
            <p
              role="alert"
              className="mt-3 text-[13px] leading-snug text-destructive"
              data-testid="zernio-flow-error"
            >
              {flowError}
            </p>
          )}
          <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setStep(null)}
              className="inline-flex h-11 cursor-pointer items-center justify-center rounded-xl border border-border px-4 text-[15px] font-semibold hover:bg-muted"
            >
              {c.cancel}
            </button>
            <button
              type="button"
              onClick={proceed}
              data-testid="zernio-continue"
              className="inline-flex h-11 cursor-pointer items-center justify-center rounded-xl bg-primary px-5 text-[15px] font-semibold text-primary-foreground hover:opacity-90"
            >
              {c.continue}
            </button>
          </div>
        </div>
      )}

      {step === "waiting" && (
        <div data-testid="zernio-step-waiting" role="status" aria-live="polite">
          <div className="flex justify-center">
            <span className="relative grid size-14 place-items-center rounded-full bg-muted dark:bg-background">
              <AccountAvatar platform={platform} />
              <LoaderCircle
                className="absolute -inset-1 size-16 animate-spin text-muted-foreground/60"
                strokeWidth={1.25}
                aria-hidden="true"
              />
            </span>
          </div>
          <FlowHeader
            title={c.waitingTitle}
            lead={c.waitingText(PLATFORM_NAME[platform])}
            mobile={isMobile}
            center
          />
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <button
              type="button"
              onClick={() => live && platform !== "youtube" && void reopenLive()}
              className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-border px-4 text-[15px] font-semibold hover:bg-muted"
            >
              <ExternalLink className="size-4" aria-hidden="true" />
              {c.openAgain}
            </button>
            <button
              type="button"
              onClick={closeFlow}
              className="inline-flex h-11 cursor-pointer items-center justify-center rounded-xl px-4 text-[15px] font-semibold text-muted-foreground hover:bg-muted"
            >
              {c.cancel}
            </button>
          </div>
        </div>
      )}

      {step === "disconnect" && toDisconnect && (
        <div data-testid="zernio-step-disconnect">
          <FlowHeader
            title={c.confirmTitle(handleOf(toDisconnect))}
            lead={c.confirmText}
            mobile={isMobile}
          />
          <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => {
                setToDisconnect(null);
                setStep(null);
              }}
              className="inline-flex h-11 cursor-pointer items-center justify-center rounded-xl border border-border px-4 text-[15px] font-semibold hover:bg-muted"
            >
              {c.cancel}
            </button>
            <button
              type="button"
              disabled={disconnecting}
              onClick={() => void confirmDisconnect()}
              data-testid="zernio-disconnect-confirm"
              className="inline-flex h-11 cursor-pointer items-center justify-center rounded-xl bg-primary px-5 text-[15px] font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-60"
            >
              {c.confirmYes}
            </button>
          </div>
        </div>
      )}

      {step === "success" && (
        <div data-testid="zernio-step-success" role="status" aria-live="polite">
          <div className="flex justify-center">
            <span className="grid size-14 place-items-center rounded-full bg-foreground text-background">
              <CircleCheck className="size-7" aria-hidden="true" />
            </span>
          </div>
          <FlowHeader
            title={c.successTitle}
            lead={c.successText(successHandle, PLATFORM_NAME[successAccount.platform])}
            mobile={isMobile}
            center
          />
          <button
            type="button"
            onClick={finish}
            data-testid="zernio-success-done"
            className="mt-4 inline-flex h-11 w-full cursor-pointer items-center justify-center rounded-xl bg-primary px-5 text-[15px] font-semibold text-primary-foreground hover:opacity-90"
          >
            {c.done}
          </button>
        </div>
      )}
    </>
  );

  const open = step !== null;

  return (
    <li
      className="flex min-w-0 flex-col rounded-2xl border border-border bg-card p-4 dark:bg-muted"
      data-testid="module-card-zernio"
      data-module="zernio"
      data-zernio-mock={connected ? "connected" : "off"}
    >
      <div className="flex min-w-0 items-start gap-3">
        <span
          aria-hidden="true"
          className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border bg-background text-foreground"
        >
          <Send className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[16px] font-semibold leading-tight">Zernio</p>
          <p className="mt-0.5 text-[13px] text-muted-foreground">{c.role}</p>
        </div>
        <span
          className={`inline-flex min-h-6 shrink-0 items-center gap-1 rounded-full px-2 text-[11px] font-semibold ${
            connected
              ? "bg-foreground text-background"
              : "border border-border bg-muted text-muted-foreground dark:bg-background"
          }`}
          data-testid="zernio-status"
        >
          {connected && <Check className="size-3" aria-hidden="true" />}
          {connected ? c.connected : c.notConnected}
        </span>
      </div>

      <p className="mt-3 text-[14px] leading-snug">{c.text}</p>

      {connected ? (
        <div className="mt-4 min-w-0" data-testid="zernio-accounts">
          <p className="mb-1.5 text-[12px] font-medium text-muted-foreground">{c.accounts}</p>
          <ul className="overflow-hidden rounded-xl border border-border bg-background">
            <li>
              <button
                type="button"
                onClick={openPicker}
                data-testid="zernio-add-account"
                className="flex min-h-12 w-full min-w-0 cursor-pointer items-center gap-3 px-3 text-left text-[15px] font-semibold hover:bg-muted"
              >
                <span
                  aria-hidden="true"
                  className="grid size-8 shrink-0 place-items-center rounded-full border border-dashed border-border"
                >
                  <Plus className="size-4" />
                </span>
                <span className="min-w-0 flex-1 truncate">{c.addAccount}</span>
              </button>
            </li>
            {accounts.map((a) => {
              const on = a.id === activeKey;
              const h = handleOf(a);
              return (
                <li
                  key={`${a.platform}:${a.id}`}
                  className={`flex min-h-12 min-w-0 items-center gap-1 border-t border-border pr-2 ${on ? "bg-muted" : ""}`}
                  data-testid="zernio-account-row"
                  data-active={on ? "true" : undefined}
                >
                  <button
                    type="button"
                    onClick={() => setActiveId(a.id)}
                    aria-pressed={on}
                    aria-label={on ? `${h} - ${c.active}` : c.makeActive(h)}
                    className="flex min-h-12 min-w-0 flex-1 cursor-pointer items-center gap-3 px-3 text-left"
                  >
                    <AccountAvatar platform={a.platform} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-medium">{h}</span>
                      <span className="block truncate text-[12px] text-muted-foreground">
                        {PLATFORM_NAME[a.platform]}
                      </span>
                    </span>
                    {on && <Check className="size-4 shrink-0" aria-hidden="true" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => askDisconnect(a)}
                    data-testid="zernio-disconnect"
                    className="inline-flex h-9 shrink-0 cursor-pointer items-center rounded-lg px-2 text-[13px] font-semibold text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    {c.disconnect}
                  </button>
                </li>
              );
            })}
          </ul>
          {listError && (
            <p
              role="alert"
              className="mt-2 text-[13px] leading-snug text-destructive"
              data-testid="zernio-list-error"
            >
              {listError}
            </p>
          )}
        </div>
      ) : (
        <div className="mt-auto min-w-0 pt-4">
          <button
            type="button"
            onClick={openPicker}
            data-testid="zernio-connect-account"
            className="inline-flex h-10 w-full cursor-pointer items-center justify-center rounded-xl bg-primary px-4 text-[14px] font-semibold text-primary-foreground hover:opacity-90"
          >
            {c.connectAccount}
          </button>
          {listError && (
            <p
              role="alert"
              className="mt-2 text-[13px] leading-snug text-destructive"
              data-testid="zernio-list-error"
            >
              {listError}
            </p>
          )}
        </div>
      )}

      {isMobile ? (
        <Drawer open={open} onOpenChange={(o) => !o && closeFlow()}>
          <DrawerContent
            className="max-h-[90dvh] overflow-y-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
            data-testid="zernio-flow-sheet"
          >
            {body}
          </DrawerContent>
        </Drawer>
      ) : (
        <Dialog open={open} onOpenChange={(o) => !o && closeFlow()}>
          <DialogContent
            className="w-[calc(100%-2rem)] max-w-[420px] rounded-2xl"
            data-testid="zernio-flow-dialog"
          >
            {body}
          </DialogContent>
        </Dialog>
      )}
    </li>
  );
}

function FlowHeader({
  title,
  lead,
  mobile,
  center = false,
  onBack,
  backLabel,
}: {
  title: string;
  lead: string;
  mobile: boolean;
  center?: boolean;
  onBack?: () => void;
  backLabel?: string;
}) {
  const Title = mobile ? DrawerTitle : DialogTitle;
  const Lead = mobile ? DrawerDescription : DialogDescription;
  const Header = mobile ? DrawerHeader : DialogHeader;
  return (
    <Header className={`px-0 ${center ? "mt-3 text-center sm:text-center" : "text-left"}`}>
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="-ml-1 mb-1 inline-flex h-8 w-fit cursor-pointer items-center gap-1 rounded-lg px-1 text-[13px] font-semibold text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {backLabel}
        </button>
      )}
      <Title className="text-[18px] font-semibold leading-tight">{title}</Title>
      <Lead className="text-[13px] leading-snug text-muted-foreground">{lead}</Lead>
    </Header>
  );
}
